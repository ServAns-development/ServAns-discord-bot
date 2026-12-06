import { promises as fs } from "node:fs";
import path from "node:path";
import {
  DiscordAPIError,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type SlashCommandOptionsOnlyBuilder,
  type Client,
  type Guild,
  type GuildMember,
  type Message,
  type PermissionOverwriteOptions,
  type TextChannel,
} from "discord.js";
import type { Access } from "../shared/access";
import { recordAudit } from "../shared/audit";
import { getMongoDb, mongoEnabled } from "../shared/mongo";
import { renderNotice } from "../shared/panel";
import type { AuditAction, AuditTargetType } from "../shared/types";
import { addWarning, clearWarnings, listWarnings } from "./warnings";

const COLORS = {
  info: "#3291ff",
  success: "#3ba55d",
  error: "#ed4245",
} as const;

const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;
const MAX_SCHEDULE_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_TIMER_MS = 2_147_483_647;

const CHANNEL_MUTE_FLAGS = [
  "SendMessages",
  "SendMessagesInThreads",
  "AddReactions",
  "CreatePublicThreads",
  "CreatePrivateThreads",
] as const;

const CHANNEL_MUTE_OPTIONS: PermissionOverwriteOptions = {
  SendMessages: false,
  SendMessagesInThreads: false,
  AddReactions: false,
  CreatePublicThreads: false,
  CreatePrivateThreads: false,
};

type ChannelMute = {
  token: number;
  guildId: string;
  expiresAt: number;
  previous: PermissionOverwriteOptions;
};

type StoredChannelMute = {
  channelId: string;
  guildId: string;
  expiresAt: number;
  previous: PermissionOverwriteOptions;
};

const CHANNEL_MUTE_COLLECTION = "channel_mutes";

/** In-memory record of timed channel mutes, used to avoid stacked timers. */
const channelMutes = new Map<string, ChannelMute>();
let channelMuteToken = 0;

function channelMuteFile(): string {
  return path.resolve(
    process.cwd(),
    process.env.DATA_DIR?.trim() || "data",
    "channel-mutes.json",
  );
}

async function loadStoredChannelMutes(): Promise<StoredChannelMute[]> {
  if (mongoEnabled()) {
    try {
      const db = await getMongoDb();
      return await db
        .collection<StoredChannelMute>(CHANNEL_MUTE_COLLECTION)
        .find()
        .toArray();
    } catch (error) {
      console.error("[moderation] Could not load channel mutes:", error);
      return [];
    }
  }
  try {
    const raw = await fs.readFile(channelMuteFile(), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoredChannelMute[]) : [];
  } catch {
    return [];
  }
}

/** Persists the timed mutes for one guild so a restart can restore them. */
async function persistChannelMutes(guildId: string): Promise<void> {
  const entries: StoredChannelMute[] = Array.from(channelMutes.entries())
    .filter(([, mute]) => mute.guildId === guildId)
    .map(([channelId, mute]) => ({
      channelId,
      guildId,
      expiresAt: mute.expiresAt,
      previous: mute.previous,
    }));

  if (mongoEnabled()) {
    const collection = (await getMongoDb()).collection<StoredChannelMute>(
      CHANNEL_MUTE_COLLECTION,
    );
    await collection.deleteMany({ guildId });
    if (entries.length > 0) {
      await collection.insertMany(entries);
    }
    return;
  }

  let existing: StoredChannelMute[] = [];
  try {
    const raw = await fs.readFile(channelMuteFile(), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      existing = parsed as StoredChannelMute[];
    }
  } catch {
    // The file does not exist yet.
  }
  const merged = existing.filter((entry) => entry.guildId !== guildId).concat(entries);
  const file = channelMuteFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(merged, null, 2), "utf8");
}

/** Commands handled by this module. Registered alongside the ticket commands. */
export function moderationCommands(): SlashCommandOptionsOnlyBuilder[] {
  return [
    new SlashCommandBuilder()
      .setName("timeout")
      .setDescription("Time out a member so they cannot talk")
      .addUserOption((option) =>
        option.setName("member").setDescription("Member to time out").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("duration")
          .setDescription("How long, for example 10m, 1h or 2d")
          .setRequired(true),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      ),
    new SlashCommandBuilder()
      .setName("purge")
      .setDescription("Delete recent messages in this channel")
      .addIntegerOption((option) =>
        option
          .setName("amount")
          .setDescription("How many messages to delete (1–100)")
          .setRequired(true)
          .setMinValue(1)
          .setMaxValue(100),
      )
      .addUserOption((option) =>
        option.setName("member").setDescription("Only delete messages from this member"),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      ),
    new SlashCommandBuilder()
      .setName("chatmute")
      .setDescription("Mute this channel for everyone")
      .addStringOption((option) =>
        option
          .setName("duration")
          .setDescription("How long, for example 10m or 1h. Use 0 to unmute.")
          .setRequired(true),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      ),
    new SlashCommandBuilder()
      .setName("warn")
      .setDescription("Warn a member and save the warning")
      .addUserOption((option) =>
        option.setName("member").setDescription("Member to warn").setRequired(true),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Why they are being warned").setRequired(true),
      ),
    new SlashCommandBuilder()
      .setName("warnings")
      .setDescription("Show a member's saved warnings")
      .addUserOption((option) =>
        option.setName("member").setDescription("Member to inspect (defaults to you)"),
      ),
    new SlashCommandBuilder()
      .setName("clearwarnings")
      .setDescription("Clear all saved warnings for a member")
      .addUserOption((option) =>
        option.setName("member").setDescription("Member whose warnings to clear").setRequired(true),
      ),
    new SlashCommandBuilder()
      .setName("kick")
      .setDescription("Kick a member from the server")
      .addUserOption((option) =>
        option.setName("member").setDescription("Member to kick").setRequired(true),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      ),
    new SlashCommandBuilder()
      .setName("softban")
      .setDescription("Ban then immediately unban a user to remove their messages")
      .addUserOption((option) =>
        option.setName("user").setDescription("User to softban").setRequired(true),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      )
      .addIntegerOption((option) =>
        option
          .setName("delete_days")
          .setDescription("Delete this many days of their recent messages (0–7)")
          .setMinValue(0)
          .setMaxValue(7),
      ),
    new SlashCommandBuilder()
      .setName("ban")
      .setDescription("Ban a member from the server")
      .addUserOption((option) =>
        option.setName("user").setDescription("User to ban").setRequired(true),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      )
      .addIntegerOption((option) =>
        option
          .setName("delete_days")
          .setDescription("Delete this many days of their recent messages (0–7)")
          .setMinValue(0)
          .setMaxValue(7),
      ),
    new SlashCommandBuilder()
      .setName("tempban")
      .setDescription("Ban a member, then unban them automatically")
      .addUserOption((option) =>
        option.setName("user").setDescription("User to ban").setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName("duration")
          .setDescription("How long, for example 1h, 2d or 1w")
          .setRequired(true),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      )
      .addIntegerOption((option) =>
        option
          .setName("delete_days")
          .setDescription("Delete this many days of their recent messages (0–7)")
          .setMinValue(0)
          .setMaxValue(7),
      ),
    new SlashCommandBuilder()
      .setName("unban")
      .setDescription("Remove a ban from the server")
      .addStringOption((option) =>
        option.setName("user_id").setDescription("ID of the banned user").setRequired(true),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      ),
    new SlashCommandBuilder()
      .setName("slowmode")
      .setDescription("Set slowmode for a channel")
      .addIntegerOption((option) =>
        option
          .setName("seconds")
          .setDescription("Delay between messages in seconds (0 disables slowmode)")
          .setRequired(true)
          .setMinValue(0)
          .setMaxValue(21_600),
      )
      .addChannelOption((option) =>
        option.setName("channel").setDescription("Channel to change (defaults to this one)"),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      ),
    new SlashCommandBuilder()
      .setName("nickname")
      .setDescription("Change or reset a member's nickname")
      .addUserOption((option) =>
        option.setName("member").setDescription("Member to rename").setRequired(true),
      )
      .addStringOption((option) =>
        option.setName("nickname").setDescription("New nickname; leave empty to reset").setMaxLength(32),
      )
      .addStringOption((option) =>
        option.setName("reason").setDescription("Reason shown in the audit log"),
      ),
  ];
}

/** Handles a moderation command. Returns false when the command is not ours. */
export async function handleModerationCommand(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<boolean> {
  switch (interaction.commandName) {
    case "timeout":
      await handleTimeout(interaction, access);
      return true;
    case "purge":
      await handlePurge(interaction, access);
      return true;
    case "chatmute":
      await handleChatMute(interaction, access);
      return true;
    case "warn":
      await handleWarn(interaction, access);
      return true;
    case "warnings":
      await handleWarnings(interaction, access);
      return true;
    case "clearwarnings":
      await handleClearWarnings(interaction, access);
      return true;
    case "kick":
      await handleKick(interaction, access);
      return true;
    case "softban":
      await handleSoftban(interaction, access);
      return true;
    case "ban":
      await handleBan(interaction, access, false);
      return true;
    case "tempban":
      await handleBan(interaction, access, true);
      return true;
    case "unban":
      await handleUnban(interaction, access);
      return true;
    case "slowmode":
      await handleSlowmode(interaction, access);
      return true;
    case "nickname":
      await handleNickname(interaction, access);
      return true;
    default:
      return false;
  }
}

/**
 * Re-schedules bans created before the bot restarted. Temporary bans store
 * their expiry in the Discord audit reason, so they survive restarts without
 * a separate database collection.
 */
export async function restoreTempbans(client: Client, guildId: string): Promise<void> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) {
    return;
  }
  let bans;
  try {
    bans = await guild.bans.fetch();
  } catch (error) {
    console.error("[moderation] Could not read the ban list:", error);
    return;
  }
  const now = Date.now();
  for (const ban of bans.values()) {
    const match = /\[servans-tempban:(\d+)\]/.exec(ban.reason ?? "");
    if (!match) {
      continue;
    }
    const expiresAt = Number(match[1]);
    if (!Number.isFinite(expiresAt)) {
      continue;
    }
    if (expiresAt <= now) {
      await unban(guild, ban.user.id);
    } else {
      schedule(expiresAt - now, () => unban(guild, ban.user.id));
    }
  }
}

/**
 * Restores channel mutes saved before a restart. Expired mutes are lifted
 * immediately and still-active mutes get a fresh timer.
 */
export async function restoreChannelMutes(client: Client, guildId: string): Promise<void> {
  const stored = await loadStoredChannelMutes();
  const mine = stored.filter((entry) => entry.guildId === guildId);
  if (mine.length === 0) {
    return;
  }
  const guild = client.guilds.cache.get(guildId);
  if (!guild) {
    return;
  }
  const everyoneId = guild.roles.everyone.id;
  let changed = false;
  for (const entry of mine) {
    const channel =
      guild.channels.cache.get(entry.channelId) ??
      (await guild.channels.fetch(entry.channelId).catch(() => null));
    if (
      !channel ||
      !("permissionOverwrites" in channel) ||
      ("isThread" in channel && channel.isThread())
    ) {
      changed = true;
      continue;
    }
    const textChannel = channel as unknown as TextChannel;
    if (entry.expiresAt <= Date.now()) {
      changed = true;
      try {
        await textChannel.permissionOverwrites.edit(everyoneId, entry.previous, {
          reason: "Channel mute expired",
        });
      } catch (error) {
        console.error("[moderation] Could not lift an expired channel mute:", error);
      }
      continue;
    }
    const token = ++channelMuteToken;
    channelMutes.set(entry.channelId, {
      token,
      guildId,
      expiresAt: entry.expiresAt,
      previous: entry.previous,
    });
    scheduleChannelUnmute({
      guildId,
      channel: textChannel,
      everyoneId,
      token,
      delayMs: entry.expiresAt - Date.now(),
    });
  }
  if (changed) {
    await persistChannelMutes(guildId).catch((error) => {
      console.error("[moderation] Could not save channel mutes:", error);
    });
  }
}

function scheduleChannelUnmute(options: {
  guildId: string;
  channel: TextChannel;
  everyoneId: string;
  token: number;
  delayMs: number;
}): void {
  schedule(options.delayMs, async () => {
    const current = channelMutes.get(options.channel.id);
    if (!current || current.token !== options.token) {
      return;
    }
    channelMutes.delete(options.channel.id);
    try {
      await options.channel.permissionOverwrites.edit(options.everyoneId, current.previous, {
        reason: "Channel mute expired",
      });
    } catch (error) {
      console.error("[moderation] Could not expire a channel mute:", error);
    }
    await persistChannelMutes(options.guildId).catch((error) => {
      console.error("[moderation] Could not save channel mutes:", error);
    });
  });
}

/** Parses durations such as `30s`, `10m`, `1h30m`, `2d` or `1w`. */
export function parseDuration(input: string): number | null {
  const raw = input.trim().toLowerCase();
  if (!raw) {
    return null;
  }
  if (["0", "off", "none", "remove", "unmute"].includes(raw)) {
    return 0;
  }
  if (/^\d+$/.test(raw)) {
    return Number(raw) * 60_000;
  }
  const units: Record<string, number> = {
    s: 1000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
    w: 604_800_000,
  };
  let total = 0;
  let matched = false;
  const rest = raw.replace(
    /(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w)/gi,
    (_whole, amount: string, unit: string) => {
      matched = true;
      total += Number(amount) * (units[unit[0].toLowerCase()] ?? 0);
      return "";
    },
  );
  if (!matched || rest.replace(/[\s,]/g, "") !== "") {
    return null;
  }
  return Math.round(total);
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.round(ms / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds}s`);
  return parts.join(" ");
}

/** setTimeout overflows above ~24.8 days, so long waits are chained. */
function schedule(delayMs: number, task: () => void | Promise<void>): void {
  const run = (remaining: number) => {
    if (remaining <= 0) {
      void task();
      return;
    }
    const chunk = Math.min(remaining, MAX_TIMER_MS);
    setTimeout(() => run(remaining - chunk), chunk);
  };
  run(delayMs);
}

async function unban(guild: Guild, userId: string): Promise<void> {
  try {
    await guild.bans.remove(userId, "Temporary ban expired");
  } catch (error) {
    // 10026 = Unknown Ban. The ban was already lifted manually, so there is
    // nothing left to do when the temporary ban expires.
    if (error instanceof DiscordAPIError && error.code === 10026) {
      return;
    }
    console.error(`[moderation] Could not unban ${userId}:`, error);
  }
}

async function replyNotice(
  interaction: ChatInputCommandInteraction,
  title: string,
  body: string,
  color: string = COLORS.info,
): Promise<void> {
  const ephemeral = !interaction.deferred && !interaction.replied
    ? true
    : interaction.ephemeral;
  const flags =
    MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0);
  const payload = {
    flags,
    components: renderNotice(title, body, color) as never,
    allowedMentions: { parse: [] },
  };
  if (interaction.deferred || interaction.replied) {
    await interaction.editReply(payload);
  } else {
    await interaction.reply(payload);
  }
}

function actorName(interaction: ChatInputCommandInteraction): string {
  const member = interaction.member as GuildMember | null;
  return member?.displayName || interaction.user.globalName || interaction.user.username;
}

async function record(
  interaction: ChatInputCommandInteraction,
  action: AuditAction,
  targetType: AuditTargetType,
  targetId: string,
  targetLabel: string,
  summary: string,
  metadata?: Record<string, string | number | boolean | null>,
): Promise<void> {
  await recordAudit({
    actor: { id: interaction.user.id, name: actorName(interaction) },
    action,
    summary,
    targetType,
    targetId,
    targetLabel,
    metadata,
  });
}

function noPermission(
  interaction: ChatInputCommandInteraction,
  action: "moderate" | "purge" | "ban" | "admin",
): Promise<void> {
  const message =
    action === "ban"
      ? "Only administrators and CEOs can ban members."
      : action === "purge"
        ? "Only administrators and CEOs can purge messages."
        : action === "admin"
          ? "Only administrators and CEOs can use this command."
          : "Only moderators, administrators and CEOs can use this command.";
  return replyNotice(interaction, "No permission", message, COLORS.error);
}

function missingBotPermission(
  interaction: ChatInputCommandInteraction,
  permission: bigint,
  label: string,
): string | null {
  const permissions = interaction.appPermissions;
  if (permissions && !permissions.has(permission)) {
    return `I need the **${label}** permission to do that.`;
  }
  return null;
}

async function resolveTargetMember(
  interaction: ChatInputCommandInteraction,
  option: string,
): Promise<GuildMember | null> {
  const guild = interaction.guild;
  if (!guild) {
    return null;
  }
  const user = interaction.options.getUser(option);
  if (!user) {
    return null;
  }
  return (
    guild.members.cache.get(user.id) ??
    (await guild.members.fetch(user.id).catch(() => null))
  );
}

/** Checks the actor/target hierarchy and the bot's own role position. */
async function hierarchyIssue(
  interaction: ChatInputCommandInteraction,
  target: GuildMember,
): Promise<string | null> {
  const guild = interaction.guild;
  if (!guild) {
    return "This command only works in a server.";
  }
  if (target.id === interaction.user.id) {
    return "You cannot moderate yourself.";
  }
  if (target.id === guild.ownerId) {
    return "You cannot moderate the server owner.";
  }
  const actor = interaction.member as GuildMember | null;
  if (
    actor &&
    !actor.permissions.has(PermissionFlagsBits.Administrator) &&
    target.roles.highest.position >= actor.roles.highest.position
  ) {
    return `You cannot moderate **${target.displayName}** because their highest role is not below yours.`;
  }
  const me =
    guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  if (me && me.roles.highest.position <= target.roles.highest.position) {
    return `My highest role must be above **${target.displayName}**'s highest role.`;
  }
  return null;
}

async function handleTimeout(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canModerate) {
    await noPermission(interaction, "moderate");
    return;
  }
  const target = await resolveTargetMember(interaction, "member");
  if (!target) {
    await replyNotice(interaction, "Member not found", "Could not load that member.", COLORS.error);
    return;
  }
  const raw = interaction.options.getString("duration", true);
  const duration = parseDuration(raw);
  if (duration === null || duration <= 0) {
    await replyNotice(
      interaction,
      "Invalid duration",
      "Use a duration such as **10m**, **1h** or **2d**.",
      COLORS.error,
    );
    return;
  }
  if (duration < 60_000) {
    await replyNotice(interaction, "Too short", "A timeout must be at least **1 minute**.", COLORS.error);
    return;
  }
  if (duration > MAX_TIMEOUT_MS) {
    await replyNotice(interaction, "Too long", "Discord timeouts can last at most **28 days**.", COLORS.error);
    return;
  }
  const reason = (interaction.options.getString("reason") ?? "No reason provided").slice(0, 512);
  const issue = await hierarchyIssue(interaction, target);
  if (issue) {
    await replyNotice(interaction, "Cannot time out", issue, COLORS.error);
    return;
  }
  const missing = missingBotPermission(
    interaction,
    PermissionFlagsBits.ModerateMembers,
    "Moderate Members",
  );
  if (missing) {
    await replyNotice(interaction, "Missing permission", missing, COLORS.error);
    return;
  }

  try {
    await target.timeout(duration, `Timeout by ${actorName(interaction)}: ${reason}`.slice(0, 512));
  } catch (error) {
    console.error("[moderation] Timeout failed:", error);
    await replyNotice(
      interaction,
      "Could not time out",
      "Discord rejected the timeout. Check my role position and the Moderate Members permission.",
      COLORS.error,
    );
    return;
  }

  const expiresAt = Math.floor((Date.now() + duration) / 1000);
  await replyNotice(
    interaction,
    "Member timed out",
    `<@${target.id}> is timed out for **${formatDuration(duration)}** (until <t:${expiresAt}:f>).\nReason: ${reason}`,
    COLORS.success,
  );
  await record(
    interaction,
    "moderation.timeout",
    "member",
    target.id,
    `${target.user.username} (${target.id})`,
    `${actorName(interaction)} timed out ${target.user.username} for ${formatDuration(duration)}: ${reason}`,
    { durationMs: duration, reason },
  );
}

async function handlePurge(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canEdit) {
    await noPermission(interaction, "purge");
    return;
  }
  const channel = interaction.channel;
  if (!channel || !("bulkDelete" in channel) || !("messages" in channel)) {
    await replyNotice(interaction, "Wrong channel", "Purge only works in a text channel or thread.", COLORS.error);
    return;
  }
  const amount = interaction.options.getInteger("amount", true);
  const filterUser = interaction.options.getUser("member");
  const reason = (interaction.options.getString("reason") ?? "No reason provided").slice(0, 512);
  const missing = missingBotPermission(
    interaction,
    PermissionFlagsBits.ManageMessages,
    "Manage Messages",
  );
  if (missing) {
    await replyNotice(interaction, "Missing permission", missing, COLORS.error);
    return;
  }

  const textChannel = channel as unknown as TextChannel;
  const limit = filterUser ? 100 : amount;
  let messages: Message[];
  try {
    const fetched = await textChannel.messages.fetch({ limit });
    messages = Array.from(fetched.values())
      .filter((message) => !filterUser || message.author.id === filterUser.id)
      .slice(0, amount);
  } catch (error) {
    console.error("[moderation] Purge fetch failed:", error);
    await replyNotice(
      interaction,
      "Could not read messages",
      "Discord rejected the message fetch. Check the channel permissions.",
      COLORS.error,
    );
    return;
  }

  const cutoff = Date.now() - 14 * 86_400_000;
  const fresh = messages.filter((message) => !message.pinned && message.createdTimestamp > cutoff);
  const older = messages.filter((message) => !message.pinned && message.createdTimestamp <= cutoff);
  let deleted = 0;
  let skipped = messages.length - fresh.length - older.length;

  if (fresh.length > 0) {
    try {
      const removed = await textChannel.bulkDelete(fresh, true);
      deleted += removed.size;
      skipped += fresh.length - removed.size;
    } catch (error) {
      console.error("[moderation] Bulk delete failed:", error);
      skipped += fresh.length;
    }
  }
  for (const message of older) {
    try {
      await message.delete();
      deleted += 1;
    } catch (error) {
      console.error("[moderation] Could not delete an old message:", error);
      skipped += 1;
    }
  }

  await replyNotice(
    interaction,
    "Messages purged",
    [
      `Deleted **${deleted}** message${deleted === 1 ? "" : "s"}${
        filterUser ? ` from <@${filterUser.id}>` : ""
      }.`,
      skipped > 0 ? `Skipped **${skipped}** message${skipped === 1 ? "" : "s"} (pinned or too old).` : "",
      `Reason: ${reason}`,
    ]
      .filter(Boolean)
      .join("\n"),
    COLORS.success,
  );
  await record(
    interaction,
    "moderation.purge",
    "channel",
    channel.id,
    `#${textChannel.name}`,
    `${actorName(interaction)} purged ${deleted} message${deleted === 1 ? "" : "s"}${
      filterUser ? ` from ${filterUser.username}` : ""
    } in #${textChannel.name}: ${reason}`,
    { deleted, skipped, reason, memberId: filterUser?.id ?? null },
  );
}

/** Captures the @everyone overwrite so the mute can be reverted exactly. */
function readEveryoneState(
  textChannel: TextChannel,
  everyoneId: string,
): PermissionOverwriteOptions {
  const overwrite = textChannel.permissionOverwrites.cache.get(everyoneId);
  const state: PermissionOverwriteOptions = {};
  for (const flag of CHANNEL_MUTE_FLAGS) {
    state[flag] = overwrite
      ? overwrite.allow.has(flag)
        ? true
        : overwrite.deny.has(flag)
          ? false
          : null
      : null;
  }
  return state;
}

/** Clears the mute-related permissions without touching other overwrites. */
function neutralEveryoneState(): PermissionOverwriteOptions {
  const state: PermissionOverwriteOptions = {};
  for (const flag of CHANNEL_MUTE_FLAGS) {
    state[flag] = null;
  }
  return state;
}

async function handleChatMute(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canModerate) {
    await noPermission(interaction, "moderate");
    return;
  }
  const guild = interaction.guild;
  if (!guild) {
    await replyNotice(interaction, "Not in a server", "This command only works in a server.", COLORS.error);
    return;
  }
  const channel = interaction.channel;
  if (!channel || ("isThread" in channel && channel.isThread()) || !("permissionOverwrites" in channel)) {
    await replyNotice(
      interaction,
      "Wrong channel",
      "Run `/chatmute` in a normal text channel. Threads inherit their parent channel's permissions.",
      COLORS.error,
    );
    return;
  }
  const raw = interaction.options.getString("duration", true);
  const duration = parseDuration(raw);
  if (duration === null) {
    await replyNotice(
      interaction,
      "Invalid duration",
      "Use a duration such as **10m**, **1h** or **2d**, or **0** to unmute the channel.",
      COLORS.error,
    );
    return;
  }
  if (duration > MAX_SCHEDULE_MS) {
    await replyNotice(interaction, "Too long", "The longest chat mute is **365 days**.", COLORS.error);
    return;
  }
  const textChannel = channel as unknown as TextChannel;
  const everyone = guild.roles.everyone;
  const reason = (interaction.options.getString("reason") ?? "No reason provided").slice(0, 512);
  const missing = missingBotPermission(
    interaction,
    PermissionFlagsBits.ManageChannels,
    "Manage Channels",
  );
  if (missing) {
    await replyNotice(interaction, "Missing permission", missing, COLORS.error);
    return;
  }

  const existing = channelMutes.get(channel.id);

  if (duration === 0) {
    // Without a tracked mute, clear only the mute flags so the channel opens
    // again even if the bot restarted while it was muted.
    const previous = existing?.previous ?? neutralEveryoneState();
    channelMutes.delete(channel.id);
    try {
      await textChannel.permissionOverwrites.edit(everyone.id, previous, {
        reason: `Chat mute removed by ${actorName(interaction)}`,
      });
    } catch (error) {
      console.error("[moderation] Could not remove the channel mute:", error);
      await replyNotice(
        interaction,
        "Could not unmute",
        "Discord rejected the permission change. Check my Manage Channels permission.",
        COLORS.error,
      );
      return;
    }
    await persistChannelMutes(guild.id).catch((error) => {
      console.error("[moderation] Could not save channel mutes:", error);
    });
    await replyNotice(
      interaction,
      "Channel unmuted",
      `<#${channel.id}> is open for messages again.`,
      COLORS.success,
    );
    await record(
      interaction,
      "moderation.unchatmute",
      "channel",
      channel.id,
      `#${textChannel.name}`,
      `${actorName(interaction)} unmuted #${textChannel.name}`,
      { channelId: channel.id },
    );
    return;
  }

  const previous = existing?.previous ?? readEveryoneState(textChannel, everyone.id);
  const token = ++channelMuteToken;
  const expiresAt = Date.now() + duration;
  channelMutes.set(channel.id, { token, guildId: guild.id, expiresAt, previous });

  try {
    await textChannel.permissionOverwrites.edit(everyone.id, CHANNEL_MUTE_OPTIONS, {
      reason: `Channel mute by ${actorName(interaction)}: ${reason}`.slice(0, 512),
    });
    await persistChannelMutes(guild.id);
  } catch (error) {
    if (channelMutes.get(channel.id)?.token === token) {
      channelMutes.delete(channel.id);
    }
    console.error("[moderation] Channel mute failed:", error);
    await replyNotice(
      interaction,
      "Could not chat mute",
      "Discord rejected the permission change. Check my Manage Channels permission.",
      COLORS.error,
    );
    return;
  }

  scheduleChannelUnmute({
    guildId: guild.id,
    channel: textChannel,
    everyoneId: everyone.id,
    token,
    delayMs: duration,
  });

  await replyNotice(
    interaction,
    "Channel muted",
    [
      `<#${channel.id}> is muted for everyone for **${formatDuration(duration)}** (until <t:${Math.floor(expiresAt / 1000)}:f>).`,
      `Reason: ${reason}`,
    ].join("\n"),
    COLORS.success,
  );
  await record(
    interaction,
    "moderation.chatmute",
    "channel",
    channel.id,
    `#${textChannel.name}`,
    `${actorName(interaction)} muted #${textChannel.name} for ${formatDuration(duration)}: ${reason}`,
    { channelId: channel.id, durationMs: duration, reason, expiresAt },
  );
}

async function handleWarn(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canModerate) {
    await noPermission(interaction, "moderate");
    return;
  }
  const guild = interaction.guild;
  if (!guild) {
    await replyNotice(interaction, "Not in a server", "This command only works in a server.", COLORS.error);
    return;
  }
  const target = await resolveTargetMember(interaction, "member");
  if (!target) {
    await replyNotice(interaction, "Member not found", "Could not load that member.", COLORS.error);
    return;
  }
  const issue = await hierarchyIssue(interaction, target);
  if (issue) {
    await replyNotice(interaction, "Cannot warn", issue, COLORS.error);
    return;
  }
  const reason = interaction.options.getString("reason", true).trim().slice(0, 500);
  try {
    const warning = await addWarning({
      guildId: guild.id,
      userId: target.id,
      username: target.user.username,
      moderatorId: interaction.user.id,
      moderatorName: actorName(interaction),
      reason,
    });
    const total = (await listWarnings(guild.id, target.id)).length;
    await replyNotice(
      interaction,
      "Warning saved",
      [
        `<@${target.id}> has been warned.`,
        `They now have **${total}** warning${total === 1 ? "" : "s"}.`,
        `Reason: ${reason}`,
      ].join("\n"),
      COLORS.success,
    );
    await record(
      interaction,
      "moderation.warn",
      "member",
      target.id,
      `${target.user.username} (${target.id})`,
      `${actorName(interaction)} warned ${target.user.username}: ${reason}`,
      { warningId: warning.id, reason, total },
    );
  } catch (error) {
    console.error("[moderation] Could not save a warning:", error);
    await replyNotice(
      interaction,
      "Could not save warning",
      "The warning store is unavailable. Try again later.",
      COLORS.error,
    );
  }
}

async function handleWarnings(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canModerate) {
    await noPermission(interaction, "moderate");
    return;
  }
  const guild = interaction.guild;
  if (!guild) {
    await replyNotice(interaction, "Not in a server", "This command only works in a server.", COLORS.error);
    return;
  }
  const user = interaction.options.getUser("member") ?? interaction.user;
  let warnings;
  try {
    warnings = await listWarnings(guild.id, user.id);
  } catch (error) {
    console.error("[moderation] Could not read warnings:", error);
    await replyNotice(
      interaction,
      "Could not load warnings",
      "The warning store is unavailable. Try again later.",
      COLORS.error,
    );
    return;
  }
  if (warnings.length === 0) {
    await replyNotice(
      interaction,
      "Warnings",
      `<@${user.id}> has no saved warnings.`,
      COLORS.info,
    );
    return;
  }
  const recent = warnings.slice(0, 10);
  const lines = recent.map((warning, index) => {
    const when = Math.floor(warning.createdAt / 1000);
    return `**${index + 1}.** <t:${when}:R> — ${warning.reason.slice(
      0,
      200,
    )} *(by ${warning.moderatorName})*`;
  });
  if (warnings.length > recent.length) {
    lines.push(`…and **${warnings.length - recent.length}** more.`);
  }
  await replyNotice(
    interaction,
    `Warnings for ${user.username}`,
    [
      `<@${user.id}> has **${warnings.length}** warning${
        warnings.length === 1 ? "" : "s"
      }.`,
      lines.join("\n"),
    ]
      .join("\n")
      .slice(0, 3900),
    COLORS.info,
  );
}

async function handleClearWarnings(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canEdit) {
    await noPermission(interaction, "admin");
    return;
  }
  const guild = interaction.guild;
  if (!guild) {
    await replyNotice(interaction, "Not in a server", "This command only works in a server.", COLORS.error);
    return;
  }
  const target = await resolveTargetMember(interaction, "member");
  if (!target) {
    await replyNotice(interaction, "Member not found", "Could not load that member.", COLORS.error);
    return;
  }
  try {
    const count = await clearWarnings(guild.id, target.id);
    await replyNotice(
      interaction,
      "Warnings cleared",
      count === 0
        ? `<@${target.id}> had no saved warnings.`
        : `Removed **${count}** warning${count === 1 ? "" : "s"} from <@${target.id}>.`,
      COLORS.success,
    );
    await record(
      interaction,
      "moderation.clearwarnings",
      "member",
      target.id,
      `${target.user.username} (${target.id})`,
      `${actorName(interaction)} cleared ${count} warning${count === 1 ? "" : "s"} from ${
        target.user.username
      }`,
      { count },
    );
  } catch (error) {
    console.error("[moderation] Could not clear warnings:", error);
    await replyNotice(
      interaction,
      "Could not clear warnings",
      "The warning store is unavailable. Try again later.",
      COLORS.error,
    );
  }
}

async function handleKick(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canEdit) {
    await noPermission(interaction, "admin");
    return;
  }
  const target = await resolveTargetMember(interaction, "member");
  if (!target) {
    await replyNotice(interaction, "Member not found", "Could not load that member.", COLORS.error);
    return;
  }
  const issue = await hierarchyIssue(interaction, target);
  if (issue) {
    await replyNotice(interaction, "Cannot kick", issue, COLORS.error);
    return;
  }
  const missing = missingBotPermission(
    interaction,
    PermissionFlagsBits.KickMembers,
    "Kick Members",
  );
  if (missing) {
    await replyNotice(interaction, "Missing permission", missing, COLORS.error);
    return;
  }
  const reason = (interaction.options.getString("reason") ?? "No reason provided").slice(0, 512);
  try {
    await target.kick(reason);
  } catch (error) {
    console.error("[moderation] Kick failed:", error);
    await replyNotice(
      interaction,
      "Could not kick",
      "Discord rejected the kick. Check my role position and the Kick Members permission.",
      COLORS.error,
    );
    return;
  }
  await replyNotice(
    interaction,
    "Member kicked",
    `<@${target.id}> was kicked.\nReason: ${reason}`,
    COLORS.success,
  );
  await record(
    interaction,
    "moderation.kick",
    "member",
    target.id,
    `${target.user.username} (${target.id})`,
    `${actorName(interaction)} kicked ${target.user.username}: ${reason}`,
    { reason },
  );
}

async function handleSoftban(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canEdit) {
    await noPermission(interaction, "admin");
    return;
  }
  const guild = interaction.guild;
  if (!guild) {
    await replyNotice(interaction, "Not in a server", "This command only works in a server.", COLORS.error);
    return;
  }
  const user = interaction.options.getUser("user", true);
  const target =
    guild.members.cache.get(user.id) ??
    (await guild.members.fetch(user.id).catch(() => null));
  if (target) {
    const issue = await hierarchyIssue(interaction, target);
    if (issue) {
      await replyNotice(interaction, "Cannot softban", issue, COLORS.error);
      return;
    }
  }
  const missing = missingBotPermission(interaction, PermissionFlagsBits.BanMembers, "Ban Members");
  if (missing) {
    await replyNotice(interaction, "Missing permission", missing, COLORS.error);
    return;
  }
  const reason = (interaction.options.getString("reason") ?? "No reason provided").slice(0, 512);
  const deleteDays = interaction.options.getInteger("delete_days") ?? 1;
  const banReason = `Softban by ${actorName(interaction)}: ${reason}`.slice(0, 512);
  try {
    await guild.bans.create(user.id, {
      reason: banReason,
      deleteMessageSeconds: deleteDays * 86_400,
    });
  } catch (error) {
    console.error("[moderation] Softban ban step failed:", error);
    await replyNotice(
      interaction,
      "Could not softban",
      "Discord rejected the ban. Check my role position and the Ban Members permission.",
      COLORS.error,
    );
    return;
  }
  try {
    await guild.bans.remove(user.id, "Softban: message cleanup");
  } catch (error) {
    console.error("[moderation] Softban unban step failed:", error);
    await replyNotice(
      interaction,
      "Softban partially applied",
      `<@${user.id}> was banned but could not be unbanned automatically. Remove the ban manually.`,
      COLORS.error,
    );
    return;
  }
  await replyNotice(
    interaction,
    "Member soft-banned",
    [
      `<@${user.id}> was banned and immediately unbanned.`,
      `Deleted **${deleteDays}** day${deleteDays === 1 ? "" : "s"} of recent messages.`,
      `Reason: ${reason}`,
    ].join("\n"),
    COLORS.success,
  );
  await record(
    interaction,
    "moderation.softban",
    "member",
    user.id,
    `${user.username} (${user.id})`,
    `${actorName(interaction)} soft-banned ${user.username}: ${reason}`,
    { reason, deleteDays },
  );
}

async function handleUnban(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canEdit) {
    await noPermission(interaction, "admin");
    return;
  }
  const guild = interaction.guild;
  if (!guild) {
    await replyNotice(interaction, "Not in a server", "This command only works in a server.", COLORS.error);
    return;
  }
  const raw = interaction.options.getString("user_id", true).trim().replace(/[<@!>]/g, "");
  if (!/^\d{5,25}$/.test(raw)) {
    await replyNotice(
      interaction,
      "Invalid user ID",
      "Paste the numeric Discord user ID of the banned account.",
      COLORS.error,
    );
    return;
  }
  const missing = missingBotPermission(interaction, PermissionFlagsBits.BanMembers, "Ban Members");
  if (missing) {
    await replyNotice(interaction, "Missing permission", missing, COLORS.error);
    return;
  }
  const reason = (interaction.options.getString("reason") ?? "No reason provided").slice(0, 512);
  try {
    await guild.bans.remove(raw, reason);
  } catch (error) {
    if (error instanceof DiscordAPIError && error.code === 10026) {
      await replyNotice(
        interaction,
        "Not banned",
        `\`${raw}\` is not currently banned from this server.`,
        COLORS.error,
      );
      return;
    }
    console.error("[moderation] Unban failed:", error);
    await replyNotice(
      interaction,
      "Could not unban",
      "Discord rejected the unban. Check the Ban Members permission.",
      COLORS.error,
    );
    return;
  }
  await replyNotice(
    interaction,
    "User unbanned",
    `\`${raw}\` was unbanned.\nReason: ${reason}`,
    COLORS.success,
  );
  await record(
    interaction,
    "moderation.unban",
    "member",
    raw,
    `User ${raw}`,
    `${actorName(interaction)} unbanned user ${raw}: ${reason}`,
    { reason },
  );
}

async function handleSlowmode(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canModerate) {
    await noPermission(interaction, "moderate");
    return;
  }
  const channel =
    (interaction.options.getChannel("channel") ?? interaction.channel) as
      | (TextChannel & { setRateLimitPerUser?: (seconds: number, reason?: string) => Promise<unknown> })
      | null;
  if (!channel || !("setRateLimitPerUser" in channel) || typeof channel.setRateLimitPerUser !== "function") {
    await replyNotice(
      interaction,
      "Wrong channel",
      "Slowmode only works in a text channel or thread.",
      COLORS.error,
    );
    return;
  }
  const missing = missingBotPermission(
    interaction,
    PermissionFlagsBits.ManageChannels,
    "Manage Channels",
  );
  if (missing) {
    await replyNotice(interaction, "Missing permission", missing, COLORS.error);
    return;
  }
  const seconds = interaction.options.getInteger("seconds", true);
  const reason = (interaction.options.getString("reason") ?? "No reason provided").slice(0, 512);
  try {
    await channel.setRateLimitPerUser!(seconds, reason);
  } catch (error) {
    console.error("[moderation] Slowmode failed:", error);
    await replyNotice(
      interaction,
      "Could not set slowmode",
      "Discord rejected the change. Check my Manage Channels permission.",
      COLORS.error,
    );
    return;
  }
  await replyNotice(
    interaction,
    "Slowmode updated",
    seconds === 0
      ? `Slowmode is now **off** in <#${channel.id}>.`
      : `Slowmode in <#${channel.id}> is now **${formatDuration(seconds * 1000)}**.\nReason: ${reason}`,
    COLORS.success,
  );
  await record(
    interaction,
    "moderation.slowmode",
    "channel",
    channel.id,
    `#${channel.name}`,
    `${actorName(interaction)} set slowmode in #${channel.name} to ${seconds}s: ${reason}`,
    { seconds, reason },
  );
}

async function handleNickname(
  interaction: ChatInputCommandInteraction,
  access: Access,
): Promise<void> {
  if (!access.canModerate) {
    await noPermission(interaction, "moderate");
    return;
  }
  const target = await resolveTargetMember(interaction, "member");
  if (!target) {
    await replyNotice(interaction, "Member not found", "Could not load that member.", COLORS.error);
    return;
  }
  const issue = await hierarchyIssue(interaction, target);
  if (issue) {
    await replyNotice(interaction, "Cannot rename", issue, COLORS.error);
    return;
  }
  const missing = missingBotPermission(
    interaction,
    PermissionFlagsBits.ManageNicknames,
    "Manage Nicknames",
  );
  if (missing) {
    await replyNotice(interaction, "Missing permission", missing, COLORS.error);
    return;
  }
  const nickname = interaction.options.getString("nickname")?.trim() || null;
  const reason = (interaction.options.getString("reason") ?? "No reason provided").slice(0, 512);
  try {
    await target.setNickname(nickname, reason);
  } catch (error) {
    console.error("[moderation] Nickname change failed:", error);
    await replyNotice(
      interaction,
      "Could not change nickname",
      "Discord rejected the change. Check my role position and the Manage Nicknames permission.",
      COLORS.error,
    );
    return;
  }
  await replyNotice(
    interaction,
    nickname ? "Nickname changed" : "Nickname reset",
    nickname
      ? `<@${target.id}> is now **${nickname}**.\nReason: ${reason}`
      : `<@${target.id}>'s nickname was reset.`,
    COLORS.success,
  );
  await record(
    interaction,
    "moderation.nickname",
    "member",
    target.id,
    `${target.user.username} (${target.id})`,
    `${actorName(interaction)} ${nickname ? `set ${target.user.username}'s nickname to ${nickname}` : `reset ${target.user.username}'s nickname`}: ${reason}`,
    { nickname, reason },
  );
}

async function handleBan(
  interaction: ChatInputCommandInteraction,
  access: Access,
  temporary: boolean,
): Promise<void> {
  if (!access.canBan) {
    await noPermission(interaction, "ban");
    return;
  }
  const guild = interaction.guild;
  if (!guild) {
    await replyNotice(interaction, "Not in a server", "This command only works in a server.", COLORS.error);
    return;
  }
  const user = interaction.options.getUser("user", true);
  const target =
    guild.members.cache.get(user.id) ??
    (await guild.members.fetch(user.id).catch(() => null));
  if (target) {
    const issue = await hierarchyIssue(interaction, target);
    if (issue) {
      await replyNotice(interaction, temporary ? "Cannot tempban" : "Cannot ban", issue, COLORS.error);
      return;
    }
  } else {
    const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
    if (!me) {
      await replyNotice(interaction, "Not ready", "I am not connected to this server.", COLORS.error);
      return;
    }
  }
  const missing = missingBotPermission(interaction, PermissionFlagsBits.BanMembers, "Ban Members");
  if (missing) {
    await replyNotice(interaction, "Missing permission", missing, COLORS.error);
    return;
  }

  const reason = (interaction.options.getString("reason") ?? "No reason provided").slice(0, 512);
  const deleteDays = interaction.options.getInteger("delete_days") ?? 0;
  let duration: number | null = null;
  if (temporary) {
    const raw = interaction.options.getString("duration", true);
    duration = parseDuration(raw);
    if (duration === null || duration <= 0) {
      await replyNotice(
        interaction,
        "Invalid duration",
        "Use a duration such as **30m**, **1h**, **2d** or **1w**.",
        COLORS.error,
      );
      return;
    }
    if (duration > MAX_SCHEDULE_MS) {
      await replyNotice(interaction, "Too long", "The longest temporary ban is **365 days**.", COLORS.error);
      return;
    }
  }

  const expiresAt = duration === null ? null : Date.now() + duration;
  const marker = expiresAt === null ? "" : ` [servans-tempban:${expiresAt}]`;
  const auditReason = `${reason.slice(0, 512 - marker.length)}${marker}`;

  try {
    await guild.bans.create(user.id, {
      reason: auditReason,
      deleteMessageSeconds: deleteDays * 86_400,
    });
  } catch (error) {
    console.error("[moderation] Ban failed:", error);
    await replyNotice(
      interaction,
      temporary ? "Could not tempban" : "Could not ban",
      "Discord rejected the ban. Check my role position and the Ban Members permission.",
      COLORS.error,
    );
    return;
  }

  if (duration !== null && expiresAt !== null) {
    schedule(duration, () => unban(guild, user.id));
  }

  await replyNotice(
    interaction,
    temporary ? "Member temporarily banned" : "Member banned",
    [
      `<@${user.id}> was banned${
        duration === null ? "." : ` for **${formatDuration(duration)}** (until <t:${Math.floor(expiresAt! / 1000)}:f>).`
      }`,
      deleteDays > 0 ? `Deleted **${deleteDays}** day${deleteDays === 1 ? "" : "s"} of recent messages.` : "",
      `Reason: ${reason}`,
    ]
      .filter(Boolean)
      .join("\n"),
    COLORS.success,
  );
  await record(
    interaction,
    temporary ? "moderation.tempban" : "moderation.ban",
    "member",
    user.id,
    `${user.username} (${user.id})`,
    `${actorName(interaction)} ${temporary ? "temporarily banned" : "banned"} ${user.username}${
      duration === null ? "" : ` for ${formatDuration(duration)}`
    }: ${reason}`,
    {
      reason,
      durationMs: duration,
      deleteDays,
      expiresAt,
    },
  );
}
