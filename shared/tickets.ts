import { everyStaffRoleIds } from "./access";
import type { BotConfig, TicketCategory, TicketRecord } from "./types";
import { getStore, newTicketId } from "./store";
import {
  createGuildChannel,
  deleteChannel,
  DiscordApiError,
  editChannelMessage,
  getChannelMessages,
  permissionBits,
  PERMISSIONS,
  sendChannelMessage,
  sendTranscriptFile,
} from "./discord";
import {
  MESSAGE_FLAG_COMPONENTS_V2,
  renderPanelComponents,
  renderTicketComponents,
} from "./panel";
import { buildTranscriptHtml } from "./transcript";

export type Actor = {
  id: string;
  name: string;
};

export type CreateTicketInput = {
  config: BotConfig;
  category: TicketCategory;
  user: { id: string; username: string; avatar: string | null };
  guildId: string;
};

export class TicketError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "TicketError";
    this.code = code;
  }
}

function sanitizeChannelName(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);
  return cleaned || "ticket";
}

export function ticketChannelName(config: BotConfig, number: number, input: CreateTicketInput): string {
  const template = config.tickets.nameTemplate || "ticket-{number}";
  const rendered = template
    .replace(/\{number\}/g, String(number).padStart(4, "0"))
    .replace(/\{username\}/g, input.user.username)
    .replace(/\{category\}/g, input.category.id);
  return sanitizeChannelName(rendered);
}

function buildPermissionOverwrites(config: BotConfig, category: TicketCategory, userId: string) {
  const memberAllow = permissionBits(
    PERMISSIONS.VIEW_CHANNEL,
    PERMISSIONS.SEND_MESSAGES,
    PERMISSIONS.READ_MESSAGE_HISTORY,
    PERMISSIONS.ATTACH_FILES,
    PERMISSIONS.EMBED_LINKS,
  );
  const staffAllow = permissionBits(
    PERMISSIONS.VIEW_CHANNEL,
    PERMISSIONS.SEND_MESSAGES,
    PERMISSIONS.READ_MESSAGE_HISTORY,
    PERMISSIONS.ATTACH_FILES,
    PERMISSIONS.EMBED_LINKS,
    PERMISSIONS.MANAGE_MESSAGES,
  );
  const overwrites: Record<string, unknown>[] = [
    {
      id: config.guildId,
      type: 0,
      allow: "0",
      deny: permissionBits(PERMISSIONS.VIEW_CHANNEL),
    },
    {
      id: userId,
      type: 1,
      allow: memberAllow,
      deny: "0",
    },
  ];

  for (const roleId of new Set([...everyStaffRoleIds(config), ...category.staffRoleIds])) {
    overwrites.push({ id: roleId, type: 0, allow: staffAllow, deny: "0" });
  }
  return overwrites;
}

export async function createTicket(input: CreateTicketInput): Promise<TicketRecord> {
  const { config, category, user, guildId } = input;
  const store = getStore();
  await store.init();

  const existing = await store.findOpenForUser(guildId, user.id);
  if (existing.length >= config.tickets.maxOpenPerUser) {
    throw new TicketError(
      "limit",
      `You already have ${existing.length} open ticket${existing.length === 1 ? "" : "s"}. Please wait for ${existing.length === 1 ? "it" : "them"} to be handled.`,
    );
  }

  const number = await store.nextNumber(guildId);
  const id = newTicketId();
  const channelName = ticketChannelName(config, number, input);
  const parentId = category.channelCategoryId || config.tickets.defaultChannelCategoryId;

  let channelId: string;
  try {
    const channel = await createGuildChannel(guildId, {
      name: channelName,
      type: 0,
      topic: `Ticket #${String(number).padStart(4, "0")} · ${category.label} · ${user.username} (${user.id})`,
      ...(parentId ? { parent_id: parentId } : {}),
      permission_overwrites: buildPermissionOverwrites(config, category, user.id),
    });
    channelId = channel.id;
  } catch (error) {
    const detail = error instanceof DiscordApiError ? error.body : String(error);
    console.error("[tickets] Could not create ticket channel:", error);
    throw new TicketError(
      "channel",
      `Could not create the ticket channel. Check that the bot can manage channels and that the category ID is valid. ${detail.slice(0, 180)}`,
    );
  }

  const now = Date.now();
  const record: TicketRecord = {
    id,
    number,
    guildId,
    channelId,
    messageId: "",
    categoryId: category.id,
    categoryLabel: category.label,
    userId: user.id,
    username: user.username,
    userAvatar: user.avatar,
    claimedBy: null,
    claimedByName: null,
    status: "open",
    createdAt: now,
    firstResponseAt: null,
    closedAt: null,
    closedBy: null,
    closedByName: null,
    closeReason: null,
    messageCount: 0,
    hasTranscript: false,
  };

  await store.insertTicket(record);

  const allowedRoles = Array.from(new Set(category.pingRoleIds.filter(Boolean)));
  const pingLine =
    allowedRoles.length > 0
      ? `\n\n${allowedRoles.map((roleId) => `<@&${roleId}>`).join(" ")}`
      : "";

  const message = await sendChannelMessage(channelId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderTicketComponents(config, record),
    allowed_mentions: { parse: [], roles: allowedRoles, users: [user.id] },
  }).catch((error) => {
    console.error("[tickets] Could not send the ticket welcome message:", error);
    return null;
  });

  if (pingLine) {
    await sendChannelMessage(channelId, {
      content: pingLine.trim(),
      allowed_mentions: { parse: [], roles: allowedRoles },
    }).catch((error) => console.error("[tickets] Could not ping ticket roles:", error));
  }

  if (message) {
    const updated = await store.updateTicket(id, { messageId: message.id });
    return updated ?? { ...record, messageId: message.id };
  }
  return record;
}

export async function claimTicket(
  ticket: TicketRecord,
  actor: Actor,
  config: BotConfig,
): Promise<TicketRecord> {
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is already closed.");
  }
  if (ticket.claimedBy === actor.id) {
    throw new TicketError("claimed", "You already claimed this ticket.");
  }
  const store = getStore();
  const patch: Partial<TicketRecord> = {
    claimedBy: actor.id,
    claimedByName: actor.name,
    firstResponseAt: ticket.firstResponseAt ?? Date.now(),
  };
  const updated = await store.updateTicket(ticket.id, patch);
  if (!updated) {
    throw new TicketError("missing", "Ticket not found.");
  }
  await refreshTicketMessage(config, updated).catch(() => undefined);
  return updated;
}

export async function refreshTicketMessage(config: BotConfig, ticket: TicketRecord): Promise<void> {
  if (!ticket.messageId || !ticket.channelId || ticket.status !== "open") {
    return;
  }
  await editChannelMessage(ticket.channelId, ticket.messageId, {
    components: renderTicketComponents(config, ticket, {
      claimedByName: ticket.claimedByName,
    }),
  });
}

export type CloseTicketInput = {
  config: BotConfig;
  ticket: TicketRecord;
  actor: Actor;
  reason?: string | null;
};

export async function closeTicket(input: CloseTicketInput): Promise<TicketRecord> {
  const { config, ticket, actor } = input;
  if (ticket.status === "closed") {
    throw new TicketError("closed", "This ticket is already closed.");
  }
  const store = getStore();

  let messages: Awaited<ReturnType<typeof getChannelMessages>> = [];
  try {
    messages = await getChannelMessages(ticket.channelId, 1000);
  } catch (error) {
    console.error("[tickets] Could not fetch messages for the transcript:", error);
  }

  const closedAt = Date.now();
  const closing: TicketRecord = {
    ...ticket,
    status: "closed",
    closedAt,
    closedBy: actor.id,
    closedByName: actor.name,
    closeReason: input.reason?.slice(0, 500) || null,
    messageCount: messages.length,
    firstResponseAt: ticket.firstResponseAt ?? (ticket.claimedBy ? closedAt : null),
  };

  const html = buildTranscriptHtml(config, closing, messages);
  try {
    await store.setTranscript(ticket.id, html);
  } catch (error) {
    console.error("[tickets] Could not store the transcript:", error);
  }

  const updated =
    (await store.updateTicket(ticket.id, {
      status: "closed",
      closedAt,
      closedBy: actor.id,
      closedByName: actor.name,
      closeReason: closing.closeReason,
      messageCount: messages.length,
      firstResponseAt: closing.firstResponseAt,
      hasTranscript: true,
    })) ?? closing;

  if (config.tickets.transcriptChannelId) {
    const filename = `ticket-${String(ticket.number).padStart(4, "0")}.html`;
    await sendTranscriptFile(
      config.tickets.transcriptChannelId,
      filename,
      html,
      `Ticket #${String(ticket.number).padStart(4, "0")} (${ticket.categoryLabel}) was closed by **${actor.name}**.`,
    ).catch((error) => console.error("[tickets] Could not upload the transcript:", error));
  }

  try {
    await deleteChannel(ticket.channelId, `Ticket closed by ${actor.name}`);
  } catch (error) {
    if (!(error instanceof DiscordApiError && error.status === 404)) {
      console.error("[tickets] Could not delete the ticket channel:", error);
    }
  }

  return updated;
}

export async function publishPanel(config: BotConfig): Promise<{ messageId: string; channelId: string }> {
  if (!config.tickets.panelChannelId) {
    throw new TicketError(
      "channel",
      "Set a panel channel in the editor before publishing the panel.",
    );
  }
  const message = await sendChannelMessage(config.tickets.panelChannelId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderPanelComponents(config),
    allowed_mentions: { parse: [] },
  });
  return { messageId: message.id, channelId: message.channel_id };
}

export function findTicketByChannel(
  tickets: TicketRecord[],
  channelId: string,
): TicketRecord | null {
  return tickets.find((ticket) => ticket.channelId === channelId) ?? null;
}
