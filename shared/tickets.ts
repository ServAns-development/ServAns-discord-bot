import type {
  BotConfig,
  TicketCategory,
  TicketEventKind,
  TicketMessage,
  TicketRecord,
} from "./types";
import { canStaffReply, staffRank, storedStaffRank } from "./access";
import { getStore, newTicketId } from "./store";
import {
  addThreadMember,
  createThread,
  deleteChannel,
  DiscordApiError,
  editChannelMessage,
  getChannelMessages,
  removeThreadMember,
  sendChannelMessage,
  sendDirectMessage,
  sendTranscriptFile,
} from "./discord";
import {
  MESSAGE_FLAG_COMPONENTS_V2,
  renderClaimComponents,
  renderCloseRequestComponents,
  renderHelperAddedComponents,
  renderHelperRemovedComponents,
  renderNewTicketComponents,
  renderPanelComponents,
  renderTicketClosedDm,
  renderTicketComponents,
  renderTranscriptComponents,
  renderUnclaimComponents,
} from "./panel";
import { buildTranscriptHtml } from "./transcript";
import { recordAudit } from "./audit";

export type Actor = {
  id: string;
  name: string;
  /** Discord role ids, used to compute the staff rank when claiming. */
  roles?: string[];
};

export type CreateTicketInput = {
  config: BotConfig;
  category: TicketCategory;
  user: { id: string; username: string; avatar: string | null; roles?: string[] };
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
 * Tickets live in private threads. The person who opened the ticket chats in
 * the thread; the staff member who claims it is added once they take it so no
 * other staff can read or post there. Everyone else replies from the website.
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

async function addMemberToThread(threadId: string, userId: string): Promise<void> {
  try {
    await addThreadMember(threadId, userId);
  } catch (error) {
    console.error(`[tickets] Could not add ${userId} to the ticket thread:`, error);
  }
}

async function removeMemberFromThread(threadId: string, userId: string): Promise<void> {
  try {
    await removeThreadMember(threadId, userId);
  } catch (error) {
    console.error(`[tickets] Could not remove ${userId} from the ticket thread:`, error);
  }
}

/**
 * Pings the configured notification channel (falling back to the transcript
 * channel) so staff know a ticket was opened. The private thread itself is not
 * pinged because staff are not members until one of them claims the ticket.
 */
async function notifyNewTicket(
  config: BotConfig,
  ticket: TicketRecord,
  category: TicketCategory,
): Promise<void> {
  const channelId = config.tickets.notifyChannelId || config.tickets.transcriptChannelId;
  const roleIds = Array.from(new Set(category.pingRoleIds.filter(Boolean)));
  if (!channelId) {
    console.warn("[tickets] No notification or transcript channel configured; new-ticket ping skipped.");
    return;
  }
  await sendChannelMessage(channelId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderNewTicketComponents(config, ticket, category, {
      websiteUrl: ticketWebsiteUrl(ticket.id),
      roleIds,
    }),
    allowed_mentions: { parse: [], roles: roleIds, users: [ticket.userId] },
  }).catch((error) => console.error("[tickets] Could not send the new-ticket notification:", error));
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
  const premiumRoleIds = new Set(config.roles.premiumRoleIds ?? []);
  const isPremium = (user.roles ?? []).some((role) => premiumRoleIds.has(role));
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
    claimedByRank: null,
    priority: isPremium ? "premium" : "standard",
    awaitingUser: false,
    status: "open",
    createdAt: now,
    firstResponseAt: null,
    closedAt: null,
    closedBy: null,
    closedByName: null,
    closeReason: null,
    messageCount: 0,
    hasTranscript: false,
    lastMessageAt: now,
    lastMessageAuthorId: user.id,
  };

  await store.insertTicket(record);

  // The opener chats in the thread, so they must be a member of the private
  // thread. Staff are deliberately not added: only the claimer gets access.
  if (isPrivate) {
    await addMemberToThread(threadId, user.id);
  }

  const message = await sendChannelMessage(threadId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderTicketComponents(config, record, {
      websiteUrl: ticketWebsiteUrl(record.id),
    }),
    allowed_mentions: { parse: [], users: [user.id] },
  }).catch((error) => {
    console.error("[tickets] Could not send the ticket welcome message:", error);
    return null;
  });

  // Staff cannot see the private thread yet, so notify them somewhere they
  // can: the configured notification channel (or the transcript channel).
  await notifyNewTicket(config, record, category);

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
    lastMessageAt: Math.max(ticket.lastMessageAt ?? 0, record.createdAt),
    lastMessageAuthorId: record.authorId,
  };
  // Internal notes are staff-only working notes; they are not a response to
  // the opener, so they do not stop the first-response timer.
  if (
    !record.internal &&
    !ticket.firstResponseAt &&
    (record.staff || record.authorId !== ticket.userId)
  ) {
    patch.firstResponseAt = record.createdAt;
  }
  await store.updateTicket(ticket.id, patch).catch((error) =>
    console.error("[tickets] Could not update the message counter:", error),
  );
  return record;
}

/**
 * Adds a system event to the ticket conversation timeline (for example a
 * close request or its outcome). Events are stored like messages so they show
 * up on the website, in the transcript, and after a refresh.
 */
export async function recordTicketEvent(
  ticket: TicketRecord,
  kind: TicketEventKind,
  actorName: string,
  content: string,
): Promise<void> {
  const store = getStore();
  await store.addMessage({
    id: newTicketId(),
    ticketId: ticket.id,
    authorId: "system",
    authorName: actorName,
    authorAvatar: null,
    staff: false,
    bot: true,
    content,
    attachments: [],
    createdAt: Date.now(),
    source: "web",
    event: { kind, actorName },
  });
  await store
    .updateTicket(ticket.id, { messageCount: ticket.messageCount + 1 })
    .catch((error) => console.error("[tickets] Could not update the message counter:", error));
}

export type WebMessageInput = {
  config: BotConfig;
  ticket: TicketRecord;
  author: Actor & { avatar?: string | null };
  content: string;
  staff: boolean;
  /** Staff-only note: stored for the dashboard/transcript, never relayed. */
  internal?: boolean;
};

/**
 * Posts a website message into the ticket's private thread and stores it for
 * the website conversation and the transcript.
 */
export async function postWebMessage(input: WebMessageInput): Promise<TicketMessage> {
  const { ticket, author, staff, internal = false } = input;
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is closed.");
  }
  const content = input.content.trim().slice(0, 2000);
  if (!content) {
    throw new TicketError("empty", "Write a message before sending.");
  }
  if (!internal) {
    // Website users pick people/channels from the composer, which inserts the
    // Discord syntax (<@id> / <#id>). Explicitly allow those user pings while
    // keeping @everyone, @here and role pings disabled.
    const mentionedUsers = Array.from(
      new Set(Array.from(content.matchAll(/<@!?(\d+)>/g), (match) => match[1])),
    );
    const safeName = author.name.replace(/([*_`~|\\])/g, "\\$1");
    try {
      await sendChannelMessage(ticket.channelId, {
        content: `**${safeName}:** ${content}`.slice(0, 2000),
        allowed_mentions: { parse: [], users: mentionedUsers },
      });
    } catch (error) {
      // Keep the website conversation working even if Discord is temporarily
      // unavailable; the message is still stored for the dashboard and transcript.
      console.error("[tickets] Could not relay the website message to Discord:", error);
    }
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
    internal,
  });
}

/** Announces a new claim in the ticket thread without pinging anyone. */
async function announceClaim(threadId: string, name: string): Promise<void> {
  await sendChannelMessage(threadId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderClaimComponents(name),
    allowed_mentions: { parse: [] },
  }).catch((error) => console.error("[tickets] Could not announce the claim:", error));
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
  if (ticket.claimedBy) {
    throw new TicketError(
      "claimed",
      `This ticket is already claimed by ${ticket.claimedByName ?? "another staff member"}.`,
    );
  }
  const store = getStore();
  const patch: Partial<TicketRecord> = {
    claimedBy: actor.id,
    claimedByName: actor.name,
    claimedByRank: staffRank(actor.roles ?? [], config),
    firstResponseAt: ticket.firstResponseAt ?? Date.now(),
  };
  const updated = await store.updateTicket(ticket.id, patch);
  if (!updated) {
    throw new TicketError("missing", "Ticket not found.");
  }
  // Only the claimer is added to the private thread; other staff reply from
  // the dashboard instead.
  await addMemberToThread(ticket.channelId, actor.id);
  await announceClaim(ticket.channelId, actor.name);
  await recordTicketEvent(updated, "claimed", actor.name, `Ticket claimed by ${actor.name}.`);
  await refreshTicketMessage(config, updated).catch(() => undefined);
  await recordAudit({
    actor,
    action: "ticket.claim",
    summary: `${actor.name} claimed ticket #${String(ticket.number).padStart(4, "0")}.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
  });
  return updated;
}

export async function refreshTicketMessage(config: BotConfig, ticket: TicketRecord): Promise<void> {
  if (!ticket.messageId || !ticket.channelId || ticket.status !== "open") {
    return;
  }
  await editChannelMessage(ticket.channelId, ticket.messageId, {
    components: renderTicketComponents(config, ticket, {
      claimedByName: ticket.claimedByName,
      awaitingUser: ticket.awaitingUser,
      websiteUrl: ticketWebsiteUrl(ticket.id),
    }),
  });
}

/**
 * Releases a claim so the ticket shows up as unclaimed again. The previous
 * claimer loses access to the private thread; any pending close request is
 * discarded because it no longer has an owner.
 */
export async function unclaimTicket(
  ticket: TicketRecord,
  actor: Actor,
  config: BotConfig,
): Promise<TicketRecord> {
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is already closed.");
  }
  if (!ticket.claimedBy) {
    throw new TicketError("unclaimed", "This ticket is not claimed.");
  }
  // Releasing a claim is an ownership action: the claimer or a strictly
  // higher-ranked staff member may do it. Called-in helpers may reply but do
  // not get to release someone else's claim.
  const isClaimer = ticket.claimedBy === actor.id;
  const outranksClaimer =
    staffRank(actor.roles ?? [], config) > storedStaffRank(ticket.claimedByRank);
  if (!isClaimer && !outranksClaimer) {
    throw new TicketError(
      "permission",
      `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can unclaim it.`,
    );
  }
  const previousClaimer = ticket.claimedBy;
  const store = getStore();
  const updated =
    (await store.updateTicket(ticket.id, {
      claimedBy: null,
      claimedByName: null,
      claimedByRank: null,
      closeRequest: null,
    })) ?? {
      ...ticket,
      claimedBy: null,
      claimedByName: null,
      claimedByRank: null,
      closeRequest: null,
    };
  await removeMemberFromThread(ticket.channelId, previousClaimer);
  await sendChannelMessage(ticket.channelId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderUnclaimComponents(actor.name),
    allowed_mentions: { parse: [] },
  }).catch((error) => console.error("[tickets] Could not announce the unclaim:", error));
  await recordTicketEvent(
    updated,
    "unclaimed",
    actor.name,
    `Claim released by ${actor.name}. The ticket is unclaimed again.`,
  );
  await refreshTicketMessage(config, updated).catch(() => undefined);
  await recordAudit({
    actor,
    action: "ticket.unclaim",
    summary: `${actor.name} released the claim on ticket #${String(ticket.number).padStart(4, "0")}.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
  });
  return updated;
}

/**
 * Manually marks a ticket as waiting for the opener's reply (or active again).
 * This is a staff-owned status: it never changes automatically, and the ticket
 * list can filter on it.
 */
export async function setTicketAwaitingUser(
  ticket: TicketRecord,
  actor: Actor,
  config: BotConfig,
  awaiting: boolean,
): Promise<TicketRecord> {
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is already closed.");
  }
  if (!canStaffReply(ticket, actor.id, actor.roles ?? [], config)) {
    throw new TicketError(
      "permission",
      `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can change its status.`,
    );
  }
  if (Boolean(ticket.awaitingUser) === awaiting) {
    return ticket;
  }
  const store = getStore();
  const updated =
    (await store.updateTicket(ticket.id, { awaitingUser: awaiting })) ?? {
      ...ticket,
      awaitingUser: awaiting,
    };
  await recordTicketEvent(
    updated,
    awaiting ? "awaiting-user" : "awaiting-staff",
    actor.name,
    awaiting
      ? `${actor.name} marked the ticket as awaiting a reply from ${ticket.username}.`
      : `${actor.name} marked the ticket as active again.`,
  );
  await refreshTicketMessage(config, updated).catch(() => undefined);
  await recordAudit({
    actor,
    action: "ticket.awaiting",
    summary: `${actor.name} marked ticket #${String(ticket.number).padStart(4, "0")} as ${
      awaiting ? "awaiting user" : "awaiting staff"
    }.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
    metadata: { awaiting },
  });
  return updated;
}

/**
 * Hands a claimed ticket over to another staff member. The previous claimer
 * loses access to the private thread and the new claimer is added to it. Only
 * the current claimer or a strictly higher-ranked staff member may transfer.
 */
export async function transferTicket(
  ticket: TicketRecord,
  actor: Actor,
  target: { id: string; name: string; roles?: string[] },
  config: BotConfig,
): Promise<TicketRecord> {
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is already closed.");
  }
  if (!ticket.claimedBy) {
    throw new TicketError("unclaimed", "This ticket is not claimed yet. Claim it first.");
  }
  const isClaimer = ticket.claimedBy === actor.id;
  const outranksClaimer =
    staffRank(actor.roles ?? [], config) > storedStaffRank(ticket.claimedByRank);
  if (!isClaimer && !outranksClaimer) {
    throw new TicketError(
      "permission",
      `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can transfer it.`,
    );
  }
  if (target.id === ticket.userId) {
    throw new TicketError("opener", "The ticket opener cannot be the claimer.");
  }
  if (target.id === ticket.claimedBy) {
    throw new TicketError("claimed", "This ticket is already assigned to that member.");
  }
  if (staffRank(target.roles ?? [], config) <= 0) {
    throw new TicketError("target", "That member does not have ticket staff access.");
  }

  const store = getStore();
  const previousClaimer = ticket.claimedBy;
  const previousClaimerName = ticket.claimedByName ?? "the previous claimer";
  const updated =
    (await store.updateTicket(ticket.id, {
      claimedBy: target.id,
      claimedByName: target.name,
      claimedByRank: staffRank(target.roles ?? [], config),
      calledUserIds: (ticket.calledUserIds ?? []).filter((id) => id !== target.id),
      closeRequest: null,
    })) ?? {
      ...ticket,
      claimedBy: target.id,
      claimedByName: target.name,
      claimedByRank: staffRank(target.roles ?? [], config),
      calledUserIds: (ticket.calledUserIds ?? []).filter((id) => id !== target.id),
      closeRequest: null,
    };

  await removeMemberFromThread(ticket.channelId, previousClaimer);
  await addMemberToThread(ticket.channelId, target.id);

  const safeName = actor.name.replace(/([*_`~|\\])/g, "\\$1");
  await sendChannelMessage(ticket.channelId, {
    content: `🔄 **${safeName}** transferred this ticket to <@${target.id}>.`.slice(0, 2000),
    allowed_mentions: { parse: [], users: [target.id] },
  }).catch((error) => console.error("[tickets] Could not announce the transfer:", error));

  await recordTicketEvent(
    updated,
    "transferred",
    actor.name,
    `Ticket transferred from ${previousClaimerName} to ${target.name} by ${actor.name}.`,
  );
  await refreshTicketMessage(config, updated).catch(() => undefined);
  await recordAudit({
    actor,
    action: "ticket.transfer",
    summary: `${actor.name} transferred ticket #${String(ticket.number).padStart(4, "0")} from ${previousClaimerName} to ${target.name}.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
    metadata: { from: previousClaimerName, to: target.name },
  });
  return updated;
}

/**
 * Escalates a claimed ticket to a strictly higher-ranked staff member. Works
 * like a transfer, but the target must outrank the current claimer and the
 * hand-over is announced as an escalation with an optional reason.
 */
export async function escalateTicket(
  ticket: TicketRecord,
  actor: Actor,
  target: { id: string; name: string; roles?: string[] },
  config: BotConfig,
  reason: string,
): Promise<TicketRecord> {
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is already closed.");
  }
  if (!ticket.claimedBy) {
    throw new TicketError("unclaimed", "This ticket is not claimed yet. Claim it first.");
  }
  const isClaimer = ticket.claimedBy === actor.id;
  const outranksClaimer =
    staffRank(actor.roles ?? [], config) > storedStaffRank(ticket.claimedByRank);
  if (!isClaimer && !outranksClaimer) {
    throw new TicketError(
      "permission",
      `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can escalate it.`,
    );
  }
  if (target.id === ticket.userId) {
    throw new TicketError("opener", "The ticket opener cannot be the claimer.");
  }
  if (target.id === ticket.claimedBy) {
    throw new TicketError("claimed", "This ticket is already assigned to that member.");
  }
  const targetRank = staffRank(target.roles ?? [], config);
  if (targetRank <= storedStaffRank(ticket.claimedByRank)) {
    throw new TicketError(
      "target",
      "Choose a staff member with a higher rank than the current claimer.",
    );
  }
  const trimmedReason = reason.trim().slice(0, 500);

  const store = getStore();
  const previousClaimer = ticket.claimedBy;
  const previousClaimerName = ticket.claimedByName ?? "the previous claimer";
  const updated =
    (await store.updateTicket(ticket.id, {
      claimedBy: target.id,
      claimedByName: target.name,
      claimedByRank: targetRank,
      calledUserIds: (ticket.calledUserIds ?? []).filter((id) => id !== target.id),
      closeRequest: null,
    })) ?? {
      ...ticket,
      claimedBy: target.id,
      claimedByName: target.name,
      claimedByRank: targetRank,
      calledUserIds: (ticket.calledUserIds ?? []).filter((id) => id !== target.id),
      closeRequest: null,
    };

  await removeMemberFromThread(ticket.channelId, previousClaimer);
  await addMemberToThread(ticket.channelId, target.id);

  const safeName = actor.name.replace(/([*_`~|\\])/g, "\\$1");
  const reasonLine = trimmedReason ? `\n**Reason:** ${trimmedReason}` : "";
  await sendChannelMessage(ticket.channelId, {
    content:
      `🚨 **${safeName}** escalated this ticket from ${previousClaimerName} to <@${target.id}>.${reasonLine}`.slice(
        0,
        2000,
      ),
    allowed_mentions: { parse: [], users: [target.id] },
  }).catch((error) => console.error("[tickets] Could not announce the escalation:", error));

  await recordTicketEvent(
    updated,
    "escalated",
    actor.name,
    `Ticket escalated from ${previousClaimerName} to ${target.name} by ${actor.name}.${trimmedReason ? ` Reason: ${trimmedReason}` : ""}`,
  );
  await refreshTicketMessage(config, updated).catch(() => undefined);
  await recordAudit({
    actor,
    action: "ticket.escalate",
    summary: `${actor.name} escalated ticket #${String(ticket.number).padStart(4, "0")} from ${previousClaimerName} to ${target.name}.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
    metadata: {
      from: previousClaimerName,
      to: target.name,
      reason: trimmedReason || null,
    },
  });
  return updated;
}

/**
 * Adds a member to the private thread and pings them, so a claimer can pull in
 * someone with more context or a higher rank. The called member may reply from
 * the dashboard even though they are not the claimer.
 */
export async function callTicketMember(
  ticket: TicketRecord,
  actor: Actor,
  target: { id: string; name: string },
  config: BotConfig,
): Promise<TicketRecord> {
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is already closed.");
  }
  if (target.id === actor.id) {
    throw new TicketError("self", "You cannot call yourself.");
  }
  if (target.id === ticket.userId) {
    throw new TicketError("opener", "That member already opened this ticket.");
  }
  if (!canStaffReply(ticket, actor.id, actor.roles ?? [], config)) {
    throw new TicketError(
      "permission",
      `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can call someone in.`,
    );
  }
  if (ticket.calledUserIds?.includes(target.id)) {
    throw new TicketError("called", "That member has already been called into this ticket.");
  }
  const store = getStore();
  const calledUserIds = [...(ticket.calledUserIds ?? []), target.id];
  const updated = (await store.updateTicket(ticket.id, { calledUserIds })) ?? {
    ...ticket,
    calledUserIds,
  };
  await addMemberToThread(ticket.channelId, target.id);
  await sendChannelMessage(ticket.channelId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderHelperAddedComponents(actor.name, target.id),
    allowed_mentions: { parse: [], users: [target.id] },
  }).catch((error) => console.error("[tickets] Could not announce the call for help:", error));
  await recordTicketEvent(
    updated,
    "helper-called",
    actor.name,
    `${actor.name} called ${target.name} in to help with this ticket.`,
  );
  await recordAudit({
    actor,
    action: "ticket.call",
    summary: `${actor.name} called ${target.name} in to ticket #${String(ticket.number).padStart(4, "0")}.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
    metadata: { helper: target.name, helperId: target.id },
  });
  return updated;
}

/**
 * Removes a helper that was previously called into the ticket. The claimer (or
 * a higher-ranked staff member) can remove anyone; a helper may also remove
 * themselves. The helper loses access to the private thread.
 */
export async function removeCalledTicketMember(
  ticket: TicketRecord,
  actor: Actor,
  target: { id: string; name: string },
  config: BotConfig,
): Promise<TicketRecord> {
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is already closed.");
  }
  if (!ticket.calledUserIds?.includes(target.id)) {
    throw new TicketError("not-called", "That member is not called into this ticket.");
  }
  const isClaimer = ticket.claimedBy === actor.id;
  const outranksClaimer =
    staffRank(actor.roles ?? [], config) > storedStaffRank(ticket.claimedByRank);
  if (!isClaimer && !outranksClaimer && target.id !== actor.id) {
    throw new TicketError(
      "permission",
      `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can remove helpers.`,
    );
  }
  const store = getStore();
  const calledUserIds = (ticket.calledUserIds ?? []).filter((id) => id !== target.id);
  const updated = (await store.updateTicket(ticket.id, { calledUserIds })) ?? {
    ...ticket,
    calledUserIds,
  };
  await removeMemberFromThread(ticket.channelId, target.id);
  const self = target.id === actor.id;
  await sendChannelMessage(ticket.channelId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderHelperRemovedComponents(actor.name, target.id, self),
    allowed_mentions: { parse: [], users: self ? [] : [target.id] },
  }).catch((error) => console.error("[tickets] Could not announce the helper removal:", error));
  await recordTicketEvent(
    updated,
    "helper-removed",
    actor.name,
    self
      ? `${actor.name} left the ticket.`
      : `${actor.name} removed ${target.name} from the ticket.`,
  );
  await recordAudit({
    actor,
    action: "ticket.remove-call",
    summary: self
      ? `${actor.name} left ticket #${String(ticket.number).padStart(4, "0")}.`
      : `${actor.name} removed ${target.name} from ticket #${String(ticket.number).padStart(4, "0")}.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
    metadata: { helper: target.name, helperId: target.id, self },
  });
  return updated;
}

/**
 * Sends a close request container to the ticket opener with Confirm and Keep
 * open buttons. The request is stored so the website can show it too.
 */
export async function requestTicketClose(
  ticket: TicketRecord,
  actor: Actor,
  config: BotConfig,
  reason: string,
): Promise<TicketRecord> {
  if (ticket.status !== "open") {
    throw new TicketError("closed", "This ticket is already closed.");
  }
  const trimmed = reason.trim().slice(0, 500);
  if (!trimmed) {
    throw new TicketError("reason", "Give a reason for closing the ticket.");
  }
  if (!canStaffReply(ticket, actor.id, actor.roles ?? [], config)) {
    throw new TicketError(
      "permission",
      `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can request a close.`,
    );
  }
  const store = getStore();
  const closeRequest = {
    reason: trimmed,
    requestedBy: actor.id,
    requestedByName: actor.name,
    requestedAt: Date.now(),
  };
  const updated = (await store.updateTicket(ticket.id, { closeRequest })) ?? {
    ...ticket,
    closeRequest,
  };
  await recordTicketEvent(
    updated,
    "close-request",
    actor.name,
    `Close requested by ${actor.name}: ${trimmed}`,
  );
  await sendChannelMessage(ticket.channelId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderCloseRequestComponents(config, updated),
    allowed_mentions: { parse: [], users: [ticket.userId] },
  }).catch((error) => console.error("[tickets] Could not send the close request:", error));
  await recordAudit({
    actor,
    action: "ticket.close-request",
    summary: `${actor.name} requested to close ticket #${String(ticket.number).padStart(4, "0")}.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
    metadata: { reason: trimmed },
  });
  return updated;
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
    const transcriptComponents = renderTranscriptComponents(config, closing, {
      closedByName: actor.name,
      closedAt,
      filename,
      websiteUrl: ticketWebsiteUrl(ticket.id),
    });
    await sendTranscriptFile(
      config.tickets.transcriptChannelId,
      filename,
      html,
      `Ticket #${String(ticket.number).padStart(4, "0")} (${ticket.categoryLabel}) was closed by **${actor.name}**.`,
      transcriptComponents,
    ).catch((error) => console.error("[tickets] Could not upload the transcript:", error));
  }

  // DM the opener after the transcript is saved so they keep a record even
  // though the thread is about to disappear. Closed DMs are not an error.
  await sendDirectMessage(ticket.userId, {
    flags: MESSAGE_FLAG_COMPONENTS_V2,
    components: renderTicketClosedDm(closing, {
      closedByName: actor.name,
      websiteUrl: ticketWebsiteUrl(ticket.id),
    }),
    allowed_mentions: { parse: [] },
  }).catch((error) => console.warn("[tickets] Could not DM the ticket opener:", error));

  try {
    await deleteChannel(ticket.channelId, `Ticket closed by ${actor.name}`);
  } catch (error) {
    if (!(error instanceof DiscordApiError && error.status === 404)) {
      console.error("[tickets] Could not delete the ticket thread:", error);
    }
  }

  await recordAudit({
    actor,
    action: "ticket.close",
    summary: `${actor.name} closed ticket #${String(ticket.number).padStart(4, "0")}.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
    metadata: { reason: closing.closeReason },
  });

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
