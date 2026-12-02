import type {
  BotConfig,
  TicketCategory,
  TicketMessage,
  TicketRecord,
} from "./types";
import { getStore, newTicketId } from "./store";
import {
  addThreadMember,
  createThread,
  deleteChannel,
  DiscordApiError,
  editChannelMessage,
  getChannelMessages,
  listGuildMembers,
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

export function ticketWebsiteUrl(ticketId: string): string | null {
  const base = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}/tickets/${ticketId}` : null;
}

/**
 * Tickets live in private threads. The person who opened the ticket is not
 * added to the thread: they talk to the team from the website, and the bot
 * relays messages between the two sides. Staff are added separately because a
 * private thread is only visible to its members.
 */
async function createPrivateThread(
  parentId: string,
  name: string,
): Promise<{ id: string; private: boolean }> {
  try {
    const thread = await createThread(parentId, {
      name,
      type: 12,
      invitable: false,
      auto_archive_duration: 10080,
    });
    return { id: thread.id, private: true };
  } catch (error) {
    // Some servers cannot use private threads (boost level or channel
    // settings). Fall back to a regular thread so tickets still work.
    if (error instanceof DiscordApiError && (error.status === 400 || error.status === 403)) {
      console.warn("[tickets] Private threads unavailable, creating a public thread instead:", error.body);
      const thread = await createThread(parentId, {
        name,
        type: 11,
        auto_archive_duration: 10080,
      });
      return { id: thread.id, private: false };
    }
    throw error;
  }
}

async function addStaffToThread(
  guildId: string,
  threadId: string,
  roleIds: Set<string>,
): Promise<void> {
  if (roleIds.size === 0) {
    return;
  }
  try {
    const members = await listGuildMembers(guildId, 2000);
    const targets = members.filter((member) => member.roles.some((roleId) => roleIds.has(roleId)));
    for (const member of targets) {
      await addThreadMember(threadId, member.user.id).catch((error) => {
        console.error(`[tickets] Could not add ${member.user.id} to the ticket thread:`, error);
      });
    }
  } catch (error) {
    console.error("[tickets] Could not load guild members to add ticket staff:", error);
  }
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

  const parentId = category.threadChannelId || config.tickets.threadChannelId;
  if (!parentId) {
    throw new TicketError(
      "channel",
      "Tickets are not configured yet. Ask an administrator to choose a thread channel in the editor.",
    );
  }

  const number = await store.nextNumber(guildId);
  const id = newTicketId();
  const name = ticketChannelName(config, number, input);

  let threadId: string;
  let isPrivate = false;
  try {
    const thread = await createPrivateThread(parentId, name);
    threadId = thread.id;
    isPrivate = thread.private;
  } catch (error) {
    const detail = error instanceof DiscordApiError ? error.body : String(error);
    console.error("[tickets] Could not create the ticket thread:", error);
    throw new TicketError(
      "channel",
      `Could not create the private ticket thread. Check that the bot can create private threads in the configured channel. ${detail.slice(0, 180)}`,
    );
  }

  const now = Date.now();
  const record: TicketRecord = {
    id,
    number,
    guildId,
    channelId: threadId,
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

  // Private threads are only visible to their members, so add every staff
  // role that may handle this ticket before pinging them.
  if (isPrivate) {
    const staffRoleIds = new Set<string>([
      ...config.roles.adminRoleIds,
      ...config.roles.ceoRoleIds,
      ...config.roles.moderatorRoleIds,
      ...config.roles.ticketAccessRoleIds,
      ...category.staffRoleIds,
      ...category.pingRoleIds,
    ]);
    await addStaffToThread(guildId, threadId, staffRoleIds);
  }

  const allowedRoles = Array.from(new Set(category.pingRoleIds.filter(Boolean)));
  const pingLine =
    allowedRoles.length > 0
      ? `\n\n${allowedRoles.map((roleId) => `<@&${roleId}>`).join(" ")}`
      : "";

  const message = await sendChannelMessage(threadId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderTicketComponents(config, record, {
      websiteUrl: ticketWebsiteUrl(record.id),
    }),
    allowed_mentions: { parse: [], roles: allowedRoles, users: [user.id] },
  }).catch((error) => {
    console.error("[tickets] Could not send the ticket welcome message:", error);
    return null;
  });

  if (pingLine) {
    await sendChannelMessage(threadId, {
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

export async function recordTicketMessage(
  ticket: TicketRecord,
  message: Omit<TicketMessage, "ticketId">,
): Promise<TicketMessage> {
  const store = getStore();
  const record: TicketMessage = { ...message, ticketId: ticket.id };
  await store.addMessage(record);
  const patch: Partial<TicketRecord> = {
    messageCount: ticket.messageCount + 1,
  };
  if (!ticket.firstResponseAt && (record.staff || record.authorId !== ticket.userId)) {
    patch.firstResponseAt = record.createdAt;
  }
  await store.updateTicket(ticket.id, patch).catch((error) =>
    console.error("[tickets] Could not update the message counter:", error),
  );
  return record;
}

export type WebMessageInput = {
  config: BotConfig;
  ticket: TicketRecord;
  author: Actor & { avatar?: string | null };
  content: string;
  staff: boolean;
};

/**
 * Posts a website message into the ticket's private thread and stores it for
 * the website conversation and the transcript.
 */
export async function postWebMessage(input: WebMessageInput): Promise<TicketMessage> {
  const { ticket, author, staff } = input;
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is closed.");
  }
  const content = input.content.trim().slice(0, 2000);
  if (!content) {
    throw new TicketError("empty", "Write a message before sending.");
  }
  try {
    await sendChannelMessage(ticket.channelId, {
      content: `**${author.name}** · via website\n${content}`.slice(0, 2000),
      allowed_mentions: { parse: [] },
    });
  } catch (error) {
    // Keep the website conversation working even if Discord is temporarily
    // unavailable; the message is still stored for the dashboard and transcript.
    console.error("[tickets] Could not relay the website message to Discord:", error);
  }
  return recordTicketMessage(ticket, {
    id: newTicketId(),
    authorId: author.id,
    authorName: author.name,
    authorAvatar: author.avatar ?? null,
    staff,
    bot: false,
    content,
    attachments: [],
    createdAt: Date.now(),
    source: "web",
  });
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
      websiteUrl: ticketWebsiteUrl(ticket.id),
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

  const stored = await store.listMessages(ticket.id);
  let transcriptMessages = stored;
  if (stored.length === 0) {
    try {
      const messages = await getChannelMessages(ticket.channelId, 1000);
      transcriptMessages = messages.map((message) => ({
        id: message.id,
        ticketId: ticket.id,
        authorId: message.author.id,
        authorName: message.author.global_name || message.author.username,
        authorAvatar: message.author.avatar,
        staff: message.author.id !== ticket.userId,
        bot: Boolean(message.author.bot),
        content: message.content,
        attachments: message.attachments.map((attachment) => ({
          url: attachment.url,
          name: attachment.filename,
          contentType: attachment.content_type ?? null,
        })),
        createdAt: new Date(message.timestamp).getTime(),
        source: "discord" as const,
      }));
    } catch (error) {
      console.error("[tickets] Could not fetch messages for the transcript:", error);
    }
  }

  const closedAt = Date.now();
  const messageCount = transcriptMessages.length;
  const closing: TicketRecord = {
    ...ticket,
    status: "closed",
    closedAt,
    closedBy: actor.id,
    closedByName: actor.name,
    closeReason: input.reason?.slice(0, 500) || null,
    messageCount,
    firstResponseAt: ticket.firstResponseAt ?? (ticket.claimedBy ? closedAt : null),
  };

  const html = buildTranscriptHtml(config, closing, transcriptMessages);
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
      messageCount,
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
      console.error("[tickets] Could not delete the ticket thread:", error);
    }
  }

  return updated;
}

export async function publishPanel(
  config: BotConfig,
): Promise<{ messageId: string; channelId: string; edited: boolean }> {
  if (!config.tickets.panelChannelId) {
    throw new TicketError(
      "channel",
      "Select a channel for the ticket panel in the container editor before publishing.",
    );
  }
  const payload = {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderPanelComponents(config),
    allowed_mentions: { parse: [] },
  };

  if (config.panel.messageId) {
    try {
      await editChannelMessage(config.tickets.panelChannelId, config.panel.messageId, payload);
      return {
        messageId: config.panel.messageId,
        channelId: config.tickets.panelChannelId,
        edited: true,
      };
    } catch (error) {
      if (!(error instanceof DiscordApiError && error.status === 404)) {
        throw error;
      }
      // The old message was deleted: fall through and post a new one.
    }
  }

  const message = await sendChannelMessage(config.tickets.panelChannelId, payload);
  return { messageId: message.id, channelId: message.channel_id, edited: false };
}

export function findTicketByChannel(
  tickets: TicketRecord[],
  channelId: string,
): TicketRecord | null {
  return tickets.find((ticket) => ticket.channelId === channelId) ?? null;
}
