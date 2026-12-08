import {
  ActivityType,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  REST,
  Routes,
  SlashCommandBuilder,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type GuildMember,
  type Interaction,
  type TextChannel,
} from "discord.js";
import { readConfig, writeConfig } from "../shared/config";
import { accessForRoles, canStaffReply } from "../shared/access";
import { botToken } from "../shared/discord";
import {
  renderNotice,
  renderWelcomeComponents,
} from "../shared/panel";
import {
  claimTicket,
  closeTicket,
  createTicket,
  publishPanel,
  recordTicketEvent,
  recordTicketMessage,
  ticketWebsiteUrl,
  TicketError,
} from "../shared/tickets";
import { getStore, newTicketId, storeKindLabel } from "../shared/store";
import { mongoDbName } from "../shared/mongo";
import { computeStats, formatDuration } from "../shared/stats";
import {
  handleModerationCommand,
  moderationCommands,
  restoreChannelMutes,
  restoreTempbans,
} from "./moderation";
import type { BotConfig, TicketCategory } from "../shared/types";

function rolesOf(interaction: Interaction): string[] {
  const member = interaction.member;
  if (!member) {
    return [];
  }
  const maybeMember = member as GuildMember;
  if (maybeMember.roles && "cache" in maybeMember.roles) {
    return Array.from(maybeMember.roles.cache.keys());
  }
  const rawRoles = (member as unknown as { roles?: string[] }).roles;
  return Array.isArray(rawRoles) ? rawRoles : [];
}

function displayName(interaction: Interaction): string {
  const member = interaction.member as GuildMember | null;
  if (member && "displayName" in member && member.displayName) {
    return member.displayName;
  }
  return interaction.user.globalName || interaction.user.username;
}

async function ephemeralNotice(
  interaction: any,
  title: string,
  body: string,
  color?: string,
): Promise<void> {
  const payload = {
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    components: renderNotice(title, body, color) as never,
    allowedMentions: { parse: [] },
  };
  if (interaction.deferred || interaction.replied) {
    // Keep the original visibility: a non-ephemeral deferral (e.g. /stats)
    // cannot be turned into an ephemeral reply.
    if (!interaction.ephemeral) {
      payload.flags = MessageFlags.IsComponentsV2;
    }
    await interaction.editReply(payload);
    return;
  }
  await interaction.reply(payload);
}

/**
 * Acknowledges an interaction immediately so slow work (MongoDB reads, thread
 * creation, member pagination) cannot exceed Discord's 3-second response window
 * and fail with "Unknown interaction" (10062).
 */
async function deferEphemeral(interaction: any): Promise<void> {
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }
}

function findCategory(config: BotConfig, id: string): TicketCategory | null {
  return config.tickets.categories.find((category) => category.id === id) ?? null;
}

/** Builds a single Components V2 container used by the information commands. */
function infoContainer(title: string, body: string, color = 0x3291ff): never {
  return [
    {
      type: 17,
      accent_color: color,
      components: [
        { type: 10, content: `### ${title}`.slice(0, 4000) },
        { type: 10, content: body.slice(0, 4000) },
      ],
    },
  ] as never;
}

function dashboardUrl(path = "/tickets"): string {
  const base = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}${path}` : path;
}

function humanDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

function timestamp(value: number | null | undefined): string {
  if (!value) return "Unknown";
  return `<t:${Math.floor(value / 1000)}:F>`;
}

/**
 * Resolves the member picked in an option (or the caller when omitted) to a
 * full GuildMember so role and join data are available.
 */
async function resolveMember(
  interaction: ChatInputCommandInteraction,
  optionName: string,
): Promise<GuildMember | null> {
  const guild = interaction.guild;
  if (!guild) {
    return null;
  }
  const user = interaction.options.getUser(optionName) ?? interaction.user;
  if (user.id === interaction.user.id) {
    return interaction.member as GuildMember | null;
  }
  const cached = guild.members.cache.get(user.id);
  if (cached) {
    return cached;
  }
  try {
    return await guild.members.fetch(user.id);
  } catch {
    return null;
  }
}

async function handleOpenTicket(interaction: any, categoryId: string): Promise<void> {
  await deferEphemeral(interaction);
  const config = await readConfig();
  const category = findCategory(config, categoryId);
  if (!category) {
    await ephemeralNotice(interaction, "Unknown category", "This ticket category no longer exists.", "#ed4245");
    return;
  }
  if (!interaction.guildId || interaction.guildId !== config.guildId) {
    await ephemeralNotice(interaction, "Unavailable", "Tickets can only be opened in the configured server.", "#ed4245");
    return;
  }
  if (interaction.user.bot) {
    return;
  }

  try {
    const ticket = await createTicket({
      config,
      category,
      guildId: config.guildId,
      user: {
        id: interaction.user.id,
        username: interaction.user.username,
        avatar: interaction.user.avatar,
        roles: rolesOf(interaction),
      },
    });
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: renderNotice(
        "Ticket opened",
        `Your ticket has been opened. Continue the conversation with the team on the website: ${
          ticketWebsiteUrl(ticket.id) ?? "/tickets"
        }`,
        "#3ba55d",
      ) as never,
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    const message =
      error instanceof TicketError
        ? error.message
        : "Something went wrong while opening your ticket. Please try again in a moment.";
    console.error("[bot] Open ticket failed:", error);
    await ephemeralNotice(interaction, "Could not open ticket", message, "#ed4245");
  }
}

async function currentTicket(channelId: string) {
  const store = getStore();
  const tickets = await store.listTickets();
  return tickets.find((ticket) => ticket.channelId === channelId) ?? null;
}

async function handleClaim(interaction: any, ticketId: string): Promise<void> {
  await deferEphemeral(interaction);
  const config = await readConfig();
  const access = accessForRoles(rolesOf(interaction), config);
  if (!access.canUseTickets) {
    await ephemeralNotice(interaction, "No permission", "You do not have a role that can handle tickets.", "#ed4245");
    return;
  }
  const store = getStore();
  const ticket = await store.getTicket(ticketId);
  if (!ticket) {
    await ephemeralNotice(interaction, "Unknown ticket", "This ticket could not be found.", "#ed4245");
    return;
  }
  try {
    const updated = await claimTicket(
      ticket,
      { id: interaction.user.id, name: displayName(interaction), roles: rolesOf(interaction) },
      config,
    );
    await ephemeralNotice(
      interaction,
      "Ticket claimed",
      `You are now handling ticket **#${String(updated.number).padStart(4, "0")}**.`,
      "#3ba55d",
    );
  } catch (error) {
    const message = error instanceof TicketError ? error.message : "Could not claim this ticket.";
    await ephemeralNotice(interaction, "Could not claim", message, "#ed4245");
  }
}

async function handleClosePrompt(interaction: any, ticketId: string): Promise<void> {
  await deferEphemeral(interaction);
  const config = await readConfig();
  const access = accessForRoles(rolesOf(interaction), config);
  const store = getStore();
  const ticket = await store.getTicket(ticketId);
  if (!ticket) {
    await ephemeralNotice(interaction, "Unknown ticket", "This ticket could not be found.", "#ed4245");
    return;
  }
  const isOpener = ticket.userId === interaction.user.id;
  if (!access.canUseTickets && !(isOpener && config.tickets.allowUserClose)) {
    await ephemeralNotice(
      interaction,
      "No permission",
      "You do not have permission to close this ticket.",
      "#ed4245",
    );
    return;
  }
  if (
    access.canUseTickets &&
    !isOpener &&
    !canStaffReply(ticket, interaction.user.id, rolesOf(interaction), config)
  ) {
    await ephemeralNotice(
      interaction,
      "Ticket claimed",
      `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can act on it.`,
      "#ed4245",
    );
    return;
  }
  await interaction.editReply({
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    components: [
      ...renderNotice(
        "Close this ticket?",
        "A transcript will be saved and the private thread will be deleted. This cannot be undone.",
        "#ed4245",
      ),
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 4,
            label: "Close and transcript",
            custom_id: `ticket_confirm:${ticket.id}`.slice(0, 100),
          },
          {
            type: 2,
            style: 2,
            label: "Cancel",
            custom_id: `ticket_cancel:${ticket.id}`.slice(0, 100),
          },
        ],
      },
    ] as never,
    allowedMentions: { parse: [] },
  });
}

async function handleCloseConfirm(interaction: any, ticketId: string): Promise<void> {
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferUpdate();
  }
  const config = await readConfig();
  const access = accessForRoles(rolesOf(interaction), config);
  const store = getStore();
  const ticket = await store.getTicket(ticketId);
  if (!ticket || ticket.status === "closed") {
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: renderNotice("Already closed", "This ticket has already been closed.", "#ed4245") as never,
    });
    return;
  }
  const isOpener = ticket.userId === interaction.user.id;
  if (!access.canUseTickets && !(isOpener && config.tickets.allowUserClose)) {
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: renderNotice("No permission", "You cannot close this ticket.", "#ed4245") as never,
    });
    return;
  }
  if (
    access.canUseTickets &&
    !isOpener &&
    !canStaffReply(ticket, interaction.user.id, rolesOf(interaction), config)
  ) {
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: renderNotice(
        "Ticket claimed",
        `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can act on it.`,
        "#ed4245",
      ) as never,
    });
    return;
  }

  try {
    await closeTicket({
      config,
      ticket,
      actor: { id: interaction.user.id, name: displayName(interaction) },
      reason: "Closed from ticket buttons",
    });
  } catch (error) {
    console.error("[bot] Close failed:", error);
    if (interaction.channel) {
      await interaction.channel
        .send("Could not finish closing this ticket. A team member should check the bot logs.")
        .catch(() => undefined);
    }
  }
}

async function handleCloseRequestDecision(
  interaction: any,
  ticketId: string,
  requestedAt: number,
  accept: boolean,
): Promise<void> {
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferUpdate();
  }
  const config = await readConfig();
  const store = getStore();
  const ticket = await store.getTicket(ticketId);
  if (!ticket || ticket.status !== "open") {
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: renderNotice("Already closed", "This ticket is no longer open.", "#ed4245") as never,
    });
    return;
  }
  const request = ticket.closeRequest;
  if (!request || (Number.isFinite(requestedAt) && request.requestedAt !== requestedAt)) {
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: renderNotice(
        "Request replaced",
        "This close request is no longer active. Ask a team member for a new one.",
        "#ed4245",
      ) as never,
    });
    return;
  }
  const isOpener = ticket.userId === interaction.user.id;
  if (!isOpener && !canStaffReply(ticket, interaction.user.id, rolesOf(interaction), config)) {
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: renderNotice(
        "No permission",
        "Only the person who opened the ticket can answer this close request.",
        "#ed4245",
      ) as never,
    });
    return;
  }

  const actorName = displayName(interaction);
  if (!accept) {
    await store.updateTicket(ticket.id, { closeRequest: null });
    await recordTicketEvent(
      ticket,
      "close-request-denied",
      actorName,
      `Close request declined by ${actorName}.`,
    );
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: renderNotice(
        "Ticket stays open",
        "The close request was declined. Reply in the thread if you still need help.",
        "#3291ff",
      ) as never,
      allowedMentions: { parse: [] },
    });
    if (interaction.channel && "send" in interaction.channel) {
      await interaction.channel
        .send(
          `<@${interaction.user.id}> declined the close request. The ticket stays open.`,
        )
        .then((message: any) =>
          setTimeout(() => void message.delete().catch(() => undefined), 6_000),
        )
        .catch(() => undefined);
    }
    return;
  }

  await interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: renderNotice(
      "Closing ticket",
      "Thanks! Saving the transcript and closing this ticket now.",
      "#3ba55d",
    ) as never,
    allowedMentions: { parse: [] },
  });
  try {
    await recordTicketEvent(
      ticket,
      "close-request-accepted",
      actorName,
      `Close request accepted by ${actorName}.`,
    );
    await closeTicket({
      config,
      ticket,
      actor: { id: interaction.user.id, name: actorName },
      reason: request.reason || "Closed after a staff close request",
    });
  } catch (error) {
    console.error("[bot] Close request failed:", error);
    if (interaction.channel) {
      await interaction.channel
        .send("Could not finish closing this ticket. A team member should check the bot logs.")
        .catch(() => undefined);
    }
  }
}

async function handleFaqAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
  if (interaction.commandName !== "faq") {
    await interaction.respond([]);
    return;
  }
  const config = await readConfig();
  const focused = interaction.options.getFocused(true);
  const query = String(focused.value ?? "")
    .toLowerCase()
    .trim();
  const choices = config.tickets.snippets
    .filter(
      (snippet) =>
        !query ||
        snippet.label.toLowerCase().includes(query) ||
        snippet.id.toLowerCase().includes(query) ||
        snippet.content.toLowerCase().includes(query),
    )
    .slice(0, 25)
    .map((snippet) => ({ name: snippet.label.slice(0, 100), value: snippet.id }));
  await interaction.respond(choices);
}

async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.deferred && !interaction.replied) {
    // /stats and /faq are public; everything else replies ephemerally.
    await interaction.deferReply(
      interaction.commandName === "stats" || interaction.commandName === "faq"
        ? {}
        : { flags: MessageFlags.Ephemeral },
    );
  }
  const config = await readConfig();
  const access = accessForRoles(rolesOf(interaction), config);

  if (await handleModerationCommand(interaction, access)) {
    return;
  }

  if (interaction.commandName === "panel") {
    if (!access.canEdit) {
      await ephemeralNotice(interaction, "No permission", "Only administrators and CEOs can publish the panel.", "#ed4245");
      return;
    }
    const target = (interaction.options.getChannel("channel") ?? interaction.channel) as TextChannel | null;
    if (!target || !("send" in target)) {
      await ephemeralNotice(interaction, "No channel", "Pick a text channel for the panel.", "#ed4245");
      return;
    }
    try {
      const withChannel = {
        ...config,
        tickets: { ...config.tickets, panelChannelId: target.id },
      };
      const result = await publishPanel(withChannel);
      await writeConfig({
        ...withChannel,
        panel: { ...withChannel.panel, messageId: result.messageId },
      });
      await ephemeralNotice(
        interaction,
        result.edited ? "Panel updated" : "Panel published",
        `The ticket panel is live in <#${target.id}>.`,
        "#3ba55d",
      );
    } catch (error) {
      console.error("[bot] Panel publish failed:", error);
      await ephemeralNotice(
        interaction,
        "Could not publish",
        "Discord rejected the panel. Check the channel permissions and the container configuration.",
        "#ed4245",
      );
    }
    return;
  }

  if (interaction.commandName === "stats") {
    if (!access.canViewStats) {
      await ephemeralNotice(interaction, "No permission", "Only administrators and CEOs can view statistics.", "#ed4245");
      return;
    }
    const stats = computeStats(config, await getStore().listTickets());
    const top = stats.byStaff.slice(0, 5);
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: [
        {
          type: 17,
          accent_color: 0x3291ff,          components: [
            { type: 10, content: "## Ticket statistics" },
            {
              type: 10,
              content: [
                `**Total** ${stats.total} · **Open** ${stats.open} · **Closed** ${stats.closed}`,
                `**Unclaimed** ${stats.unclaimed} · **Avg first response** ${formatDuration(stats.avgFirstResponseMs)}`,
                `**Handled this week** ${stats.createdLast7} opened · **This month** ${stats.createdLast30} opened`,
              ].join("\n"),
            },
            { type: 14, divider: true, spacing: 1 },
            {
              type: 10,
              content:
                top.length === 0
                  ? "No tickets have been handled yet."
                  : `**Most tickets handled**\n${top
                      .map(
                        (staff, index) =>
                          `${index + 1}. **${staff.name}** — ${staff.handled} handled (${staff.claimed} claimed, ${staff.closed} closed)`,
                      )
                      .join("\n")}`,
            },
          ],
        },
      ] as never,
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "faq") {
    const snippets = config.tickets.snippets;
    if (snippets.length === 0) {
      await interaction.editReply({
        flags: MessageFlags.IsComponentsV2,
        components: infoContainer(
          "FAQ",
          "No FAQ entries have been configured yet. An administrator can add them as snippets in the dashboard.",
        ),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const topic = interaction.options.getString("topic");
    if (!topic) {
      await interaction.editReply({
        flags: MessageFlags.IsComponentsV2,
        components: infoContainer(
          "FAQ",
          [
            "Pick a topic with `/faq topic:` to read the full answer.",
            "",
            ...snippets.map((snippet) => `• **${snippet.label}**`),
          ].join("\n"),
        ),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const wanted = topic.toLowerCase().trim();
    const snippet =
      snippets.find((entry) => entry.id === topic) ??
      snippets.find((entry) => entry.label.toLowerCase() === wanted) ??
      snippets.find((entry) => entry.id.toLowerCase() === wanted);

    if (!snippet) {
      await interaction.editReply({
        flags: MessageFlags.IsComponentsV2,
        components: infoContainer(
          "FAQ topic not found",
          `There is no FAQ entry for that topic. Available topics:\n\n${snippets
            .map((entry) => `• **${entry.label}**`)
            .join("\n")}`,
          0xed4245,
        ),
        allowedMentions: { parse: [] },
      });
      return;
    }

    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: infoContainer(snippet.label, snippet.content || "This entry has no content yet."),
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "help") {
    const lines = [
      "**Tickets**",
      "`/panel` — publish the ticket panel (CEO / admin)",
      "`/close` — close the ticket in this thread",
      "`/ticket` — show details for the ticket in this thread",
      "`/tickets` — link to the web dashboard",
      "`/stats` — ticket statistics (CEO / admin)",
      "",
      "**Moderation**",
      "`/timeout` — time out a member (moderator+)",
      "`/purge` — delete recent channel messages (CEO / admin)",
      "`/chatmute` — mute this channel for everyone (moderator+)",
      "`/warn` / `/warnings` — save and view warnings (moderator+)",
      "`/clearwarnings` — clear a member's warnings (CEO / admin)",
      "`/kick` — kick a member (CEO / admin)",
      "`/softban` — ban and immediately unban to clear messages (CEO / admin)",
      "`/ban` — ban a member (CEO / admin)",
      "`/tempban` — ban a member for a set time (CEO / admin)",
      "`/unban` — remove a ban (CEO / admin)",
      "`/slowmode` — set a channel's slowmode (moderator+)",
      "`/nickname` — change or reset a nickname (moderator+)",
      "",
      "**Utility**",
      "`/faq` — read a frequently asked question",
      "`/ping` — latency and uptime",
      "`/userinfo` — member details",
      "`/serverinfo` — server details",
      "`/avatar` — show a member avatar",
      "`/roll` — roll a die",
      "`/coinflip` — flip a coin",
    ];
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: infoContainer("ServAns commands", lines.join("\n")),
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "ping") {
    const latency = Math.max(0, Math.round(interaction.client.ws.ping));
    const uptime = interaction.client.uptime ?? 0;
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: infoContainer(
        "Pong!",
        [
          `**Gateway latency** ${latency}ms`,
          `**Uptime** ${humanDuration(uptime)}`,
        ].join("\n"),
      ),
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "userinfo") {
    const member = await resolveMember(interaction, "member");
    if (!member) {
      await ephemeralNotice(interaction, "Member not found", "Could not load that member.", "#ed4245");
      return;
    }
    const roles = member.roles.cache
      .filter((role) => role.id !== member.guild.id)
      .sort((a, b) => b.position - a.position);
    const roleLine =
      roles.size === 0
        ? "None"
        : roles
            .first(10)
            .map((role) => `<@&${role.id}>`)
            .join(" ") + (roles.size > 10 ? ` +${roles.size - 10} more` : "");
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: infoContainer(
        `Member · ${member.displayName}`,
        [
          `**Username** ${member.user.username}`,
          `**ID** \`${member.user.id}\``,
          `**Account created** ${timestamp(member.user.createdTimestamp)}`,
          `**Joined server** ${timestamp(member.joinedTimestamp)}`,
          `**Top role** ${member.roles.highest ? `<@&${member.roles.highest.id}>` : "None"}`,
          `**Roles (${roles.size})** ${roleLine}`,
          member.user.bot ? "**Bot account** yes" : "",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "serverinfo") {
    const guild = interaction.guild;
    if (!guild) {
      await ephemeralNotice(interaction, "Not in a server", "This command only works in a server.", "#ed4245");
      return;
    }
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: infoContainer(
        guild.name,
        [
          `**ID** \`${guild.id}\``,
          `**Owner** <@${guild.ownerId}>`,
          `**Created** ${timestamp(guild.createdTimestamp)}`,
          `**Members** ${guild.memberCount}`,
          `**Channels** ${guild.channels.cache.size}`,
          `**Roles** ${guild.roles.cache.size}`,
          `**Boost tier** ${guild.premiumTier}`,
        ].join("\n"),
      ),
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "avatar") {
    const member = await resolveMember(interaction, "member");
    const user = member?.user ?? interaction.user;
    const url = user.displayAvatarURL({ size: 512, extension: "png" });
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: [
        {
          type: 17,
          accent_color: 0x3291ff,
          components: [
            { type: 10, content: `### ${user.username}'s avatar` },
            { type: 12, items: [{ media: { url } }] },
          ],
        },
      ] as never,
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "roll") {
    const sides = interaction.options.getInteger("sides") ?? 100;
    const result = Math.floor(Math.random() * sides) + 1;
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: infoContainer(
        "Dice rolled",
        `<@${interaction.user.id}> rolled **${result}** (1–${sides}).`,
      ),
      allowedMentions: { parse: [], users: [interaction.user.id] },
    });
    return;
  }

  if (interaction.commandName === "coinflip") {
    const result = Math.random() < 0.5 ? "Heads" : "Tails";
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: infoContainer("Coin flipped", `<@${interaction.user.id}> got **${result}**!`),
      allowedMentions: { parse: [], users: [interaction.user.id] },
    });
    return;
  }

  if (interaction.commandName === "tickets") {
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: infoContainer(
        "Ticket dashboard",
        `Open and follow tickets on the website:\n${dashboardUrl()}`,
      ),
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "ticket") {
    if (!interaction.channelId) {
      await ephemeralNotice(interaction, "Not a ticket", "This command only works inside a ticket thread.", "#ed4245");
      return;
    }
    const ticket = await currentTicket(interaction.channelId);
    if (!ticket) {
      await ephemeralNotice(interaction, "Not a ticket", "This command only works inside a ticket thread.", "#ed4245");
      return;
    }
    if (!access.canUseTickets) {
      await ephemeralNotice(interaction, "No permission", "You do not have a role that can handle tickets.", "#ed4245");
      return;
    }
    const link = ticketWebsiteUrl(ticket.id);
    const tags =
      ticket.tags && ticket.tags.length > 0
        ? ticket.tags
            .map((id) => config.tickets.tags.find((tag) => tag.id === id)?.label ?? id)
            .join(", ")
        : "None";
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: infoContainer(
        `Ticket #${String(ticket.number).padStart(4, "0")}`,
        [
          `**Category** ${ticket.categoryLabel}`,
          `**Status** ${ticket.status === "open" ? "Open" : "Closed"}${
            ticket.status === "open" && ticket.awaitingUser ? " · awaiting user" : ""
          }`,
          `**Opened by** <@${ticket.userId}>`,
          `**Claimed by** ${ticket.claimedBy ? `<@${ticket.claimedBy}>` : "Unclaimed"}`,
          `**Tags** ${tags}`,
          `**Opened** ${timestamp(ticket.createdAt)}`,
          link ? `**Dashboard** ${link}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "close") {
    if (!interaction.channelId) {
      return;
    }
    const ticket = await currentTicket(interaction.channelId);
    if (!ticket) {
      await ephemeralNotice(interaction, "Not a ticket", "This command only works inside a ticket thread.", "#ed4245");
      return;
    }
    await handleClosePrompt(interaction, ticket.id);
  }
}

async function main(): Promise<void> {
  const token = botToken();
  if (!token) {
    console.error("DISCORD_TOKEN is missing. Add it to your .env file, then start the bot again.");
    process.exit(1);
  }
  const config = await readConfig();
  if (!config.guildId) {
    console.error("config.json has no guildId. Set it in the dashboard or config.json before starting the bot.");
    process.exit(1);
  }

  await getStore().init();
  console.log(
    `[bot] Storage: ${storeKindLabel()}${
      process.env.MONGODB_URI?.trim() ? ` (database: ${mongoDbName()})` : " — MONGODB_URI is not set"
    }`,
  );

  const client = new Client({
    // GuildMembers powers the welcome container; MessageContent lets the bot
    // mirror staff replies from ticket threads back to the website.
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });

  const commands = [
    new SlashCommandBuilder()
      .setName("panel")
      .setDescription("Publish the ticket panel in a channel")
      .addChannelOption((option) =>
        option.setName("channel").setDescription("Where to post the panel (defaults to this channel)"),
      ),
    new SlashCommandBuilder().setName("stats").setDescription("Show ticket statistics"),
    new SlashCommandBuilder().setName("close").setDescription("Close the ticket in this thread"),
    new SlashCommandBuilder()
      .setName("ticket")
      .setDescription("Show details for the ticket in this thread"),
    new SlashCommandBuilder()
      .setName("tickets")
      .setDescription("Get the link to the ticket dashboard"),
    new SlashCommandBuilder().setName("help").setDescription("List all ServAns commands"),
    new SlashCommandBuilder()
      .setName("faq")
      .setDescription("Read a frequently asked question")
      .addStringOption((option) =>
        option
          .setName("topic")
          .setDescription("FAQ topic (leave empty to list all topics)")
          .setAutocomplete(true),
      ),
    new SlashCommandBuilder()
      .setName("ping")
      .setDescription("Check the bot latency and uptime"),
    new SlashCommandBuilder()
      .setName("userinfo")
      .setDescription("Show information about a member")
      .addUserOption((option) =>
        option.setName("member").setDescription("Member to inspect (defaults to you)"),
      ),
    new SlashCommandBuilder()
      .setName("serverinfo")
      .setDescription("Show information about this server"),
    new SlashCommandBuilder()
      .setName("avatar")
      .setDescription("Show a member's avatar")
      .addUserOption((option) =>
        option.setName("member").setDescription("Member whose avatar to show (defaults to you)"),
      ),
    new SlashCommandBuilder()
      .setName("roll")
      .setDescription("Roll a die")
      .addIntegerOption((option) =>
        option
          .setName("sides")
          .setDescription("Number of sides (defaults to 100)")
          .setMinValue(2)
          .setMaxValue(1000),
      ),
    new SlashCommandBuilder().setName("coinflip").setDescription("Flip a coin"),
    ...moderationCommands(),
  ].map((command) => command.toJSON());

  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`[bot] Logged in as ${readyClient.user.tag}`);
    readyClient.user.setPresence({
      status: "online",
      activities: [{ name: "ServAns support", type: ActivityType.Watching }],
    });
    try {
      const rest = new REST({ version: "10" }).setToken(token);
      await rest.put(Routes.applicationGuildCommands(readyClient.user.id, config.guildId), {
        body: commands,
      });
      console.log(`[bot] Registered slash commands in guild ${config.guildId}`);
    } catch (error) {
      console.error("[bot] Could not register slash commands:", error);
    }
    try {
      await restoreTempbans(readyClient, config.guildId);
    } catch (error) {
      console.error("[bot] Could not restore temporary bans:", error);
    }
    try {
      await restoreChannelMutes(readyClient, config.guildId);
    } catch (error) {
      console.error("[bot] Could not restore channel mutes:", error);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (interaction.isAutocomplete()) {
        await handleFaqAutocomplete(interaction);
        return;
      }
      if (interaction.isChatInputCommand()) {
        await handleCommand(interaction);
        return;
      }
      if (interaction.isStringSelectMenu()) {
        if (interaction.customId === "ticket_open") {
          const value = interaction.values[0];
          if (value) {
            await handleOpenTicket(interaction, value);
          }
        }
        return;
      }
      if (!interaction.isButton()) {
        return;
      }
      const [action, value, stamp] = interaction.customId.split(":");
      if (action === "ticket_open" && value) {
        await handleOpenTicket(interaction, value);
      } else if (action === "ticket_claim" && value) {
        await handleClaim(interaction, value);
      } else if (action === "ticket_close" && value) {
        await handleClosePrompt(interaction, value);
      } else if (action === "ticket_confirm" && value) {
        await handleCloseConfirm(interaction, value);
      } else if (action === "ticket_cr_accept" && value) {
        await handleCloseRequestDecision(interaction, value, Number(stamp), true);
      } else if (action === "ticket_cr_decline" && value) {
        await handleCloseRequestDecision(interaction, value, Number(stamp), false);
      } else if (action === "ticket_cancel") {
        await interaction.update({
          flags: MessageFlags.IsComponentsV2,
          components: renderNotice("Cancelled", "The ticket was left open.", "#3291ff") as never,
        });
      }
    } catch (error) {
      console.error("[bot] Interaction failed:", error);
      try {
        if (interaction.isRepliable()) {
          const payload = {
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
            components: renderNotice(
              "Something went wrong",
              "The action could not be completed. Please try again, or tell an administrator.",
              "#ed4245",
            ) as never,
          };
          if (interaction.deferred || interaction.replied) {
            if (!interaction.ephemeral) {
              payload.flags = MessageFlags.IsComponentsV2;
            }
            await interaction.editReply(payload);
          } else {
            await interaction.reply(payload);
          }
        }
      } catch {
        // The interaction may have expired; nothing else to do.
      }
    }
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      const config = await readConfig();
      if (!config.welcome.enabled || !config.welcome.channelId) {
        return;
      }
      const channel = await client.channels.fetch(config.welcome.channelId).catch(() => null);
      if (!channel || !channel.isTextBased() || !("send" in channel)) {
        console.error("[bot] Welcome channel is not a sendable text channel.");
        return;
      }
      await channel.send({
        flags: MessageFlags.IsComponentsV2,
        components: renderWelcomeComponents(config, {
          id: member.id,
          username: member.user.username,
          displayName: member.displayName || member.user.globalName || member.user.username,
          memberCount: member.guild.memberCount,
        }) as never,
        allowedMentions: { parse: [], users: [member.id] },
      });
    } catch (error) {
      console.error("[bot] Could not send the welcome container:", error);
    }
  });

  client.on(Events.MessageCreate, async (message) => {
    if (!message.inGuild() || message.author.bot) {
      return;
    }
    try {
      const ticket = (await getStore().listTickets()).find(
        (entry) => entry.channelId === message.channelId && entry.status === "open",
      );
      if (!ticket) {
        return;
      }
      const isOpener = message.author.id === ticket.userId;
      // The opener, the claimer and anyone pulled in with "Call for help" are
      // members of the private thread and may chat here. Their messages are
      // mirrored to the dashboard like normal staff replies.
      const isParticipant =
        isOpener ||
        message.author.id === ticket.claimedBy ||
        (ticket.calledUserIds ?? []).includes(message.author.id);
      if (!isParticipant) {
        // Anyone else who somehow has access to the thread is asked to use the
        // dashboard instead so the conversation stays in one place.
        await message.delete().catch((error) => {
          console.error("[bot] Could not delete a non-participant ticket message:", error);
        });
        const notice =
          "Please reply to tickets from the dashboard website. Only the ticket opener, claimer and called-in helpers can chat in the thread.";
        const dm = await message.author.send(notice).catch(() => null);
        if (!dm) {
          const sent = await message.channel
            .send(`<@${message.author.id}> ${notice}`)
            .catch(() => null);
          if (sent) {
            setTimeout(() => void sent.delete().catch(() => undefined), 6_000);
          }
        }
        return;
      }
      const content = message.content?.trim() ?? "";
      if (!content && message.attachments.size === 0) {
        return;
      }
      await recordTicketMessage(ticket, {
        id: newTicketId(),
        authorId: message.author.id,
        authorName:
          message.member?.displayName ||
          message.author.globalName ||
          message.author.username,
        authorAvatar: message.author.avatar,
        staff: message.author.id !== ticket.userId,
        bot: false,
        content,
        attachments: Array.from(message.attachments.values()).map((attachment) => ({
          url: attachment.url,
          name: attachment.name,
          contentType: attachment.contentType ?? null,
        })),
        createdAt: message.createdTimestamp,
        source: "discord",
      });
    } catch (error) {
      console.error("[bot] Could not mirror a thread message:", error);
    }
  });

  client.on(Events.Error, (error) => console.error("[bot] Gateway error:", error));

  await client.login(token);
}

main().catch((error) => {
  console.error("[bot] Fatal error:", error);
  process.exit(1);
});
