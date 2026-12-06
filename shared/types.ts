/**
 * Shared domain types for the Discord bot and the Next.js dashboard.
 * This file must stay free of Node.js imports: the browser imports these types
 * (and `DEFAULT_CONFIG`) from the container editor.
 */

export type TicketCategory = {
  /** Stable id used in select option values and stored tickets. */
  id: string;
  label: string;
  description: string;
  /** Unicode emoji or a custom emoji in `<:name:id>` form. */
  emoji: string;
  /** Optional parent channel override where the private thread is created. */
  threadChannelId: string;
  /** Roles mentioned when a ticket is opened. */
  pingRoleIds: string[];
  /** Extra roles that can see and handle this category. */
  staffRoleIds: string[];
  /** Shown at the top of the new ticket thread. */
  welcome: string;
};

export type PanelBlock =
  | { type: "text"; content: string }
  | { type: "separator"; spacing: "small" | "large"; divider: boolean }
  | { type: "section"; content: string; thumbnail: string }
  | { type: "gallery"; items: { url: string; description: string }[] }
  | { type: "select"; placeholder: string; categories: string[] }
  | {
      type: "button";
      label: string;
      /** "ticket" opens a ticket in `categoryId`; "link" points at `url`. */
      action: "ticket" | "link";
      categoryId: string;
      url: string;
    };

export type TicketTag = {
  /** Stable id stored on tickets. */
  id: string;
  label: string;
  /** Hex colour used for the tag chip. */
  color: string;
};

/** A reusable staff reply that can be inserted into the ticket composer. */
export type TicketSnippet = {
  id: string;
  label: string;
  content: string;
};

export type PanelConfig = {
  accentColor: string;
  /** Discord message id last published, so Publish updates instead of reposting. */
  messageId: string;
  blocks: PanelBlock[];
};

export type WelcomeConfig = {
  enabled: boolean;
  /** Channel that receives the welcome container when a member joins. */
  channelId: string;
  accentColor: string;
  blocks: PanelBlock[];
};

export type RolesConfig = {
  /** CEOs: highest rank, full access including editor and statistics. */
  ceoRoleIds: string[];
  /** Administrators: full access, below CEOs in the staff hierarchy. */
  adminRoleIds: string[];
  /** Discord moderators: handle tickets, no editor or statistics access. */
  moderatorRoleIds: string[];
  /** Any additional role IDs that may access the staff ticket dashboard. */
  ticketAccessRoleIds: string[];
  /** Members with these roles get priority support on their tickets. */
  premiumRoleIds: string[];
};

export type TicketsConfig = {
  /** Channel where the ticket panel lives. */
  panelChannelId: string;
  /** Channel that receives HTML transcripts when tickets close. */
  transcriptChannelId: string;
  /**
   * Channel that is pinged when a new ticket opens. Falls back to the
   * transcript channel when empty.
   */
  notifyChannelId: string;
  /** Parent text channel where private ticket threads are created. */
  threadChannelId: string;
  /** Supports {number}, {username} and {category}. */
  nameTemplate: string;
  maxOpenPerUser: number;
  allowUserClose: boolean;
  categories: TicketCategory[];
  /** Premade tags staff can attach to a ticket. */
  tags: TicketTag[];
  /** Canned responses staff can insert into the reply composer. */
  snippets: TicketSnippet[];
};

export type ChangelogTarget = "standard" | "premium";

export type ChangelogConfig = {
  /** Channel that receives regular changelog containers. */
  channelId: string;
  /** Channel that receives premium changelog containers. */
  premiumChannelId: string;
  /** Roles pinged when a regular changelog is posted. */
  pingRoleIds: string[];
  /** Roles pinged when a premium changelog is posted. */
  premiumPingRoleIds: string[];
};

export type BotConfig = {
  appName: string;
  guildId: string;
  roles: RolesConfig;
  tickets: TicketsConfig;
  panel: PanelConfig;
  /** Draft container used by the Container editor's Create tab. */
  customPanel: PanelConfig;
  welcome: WelcomeConfig;
  changelog: ChangelogConfig;
};

export type TicketStatus = "open" | "closed";

/**
 * Support priority assigned when a ticket opens. Members with a configured
 * premium role get "premium" priority, which highlights the ticket in the
 * dashboard and in Discord. Older tickets have no value and count as standard.
 */
export type TicketPriority = "premium" | "standard";

export type TicketCloseRequest = {
  reason: string;
  requestedBy: string;
  requestedByName: string;
  requestedAt: number;
};

export type TicketRecord = {
  id: string;
  number: number;
  guildId: string;
  /** Discord private thread id where the ticket is archived. */
  channelId: string;
  messageId: string;
  categoryId: string;
  categoryLabel: string;
  userId: string;
  username: string;
  userAvatar: string | null;
  claimedBy: string | null;
  claimedByName: string | null;
  /**
   * Staff rank of the claimer at claim time. Higher-ranked staff may still
   * reply to a claimed ticket; legacy tickets without this value are treated
   * as rank 0 so any staff member can step in.
   */
  claimedByRank: number | null;
  /** Staff ids invited to the thread with "Call for help". */
  calledUserIds?: string[];
  /** Pending close request shown to the opener with confirm/cancel buttons. */
  closeRequest?: TicketCloseRequest | null;
  /** Ids of the premade tags attached to this ticket. */
  tags?: string[];
  /** Priority tier assigned when the ticket opened. */
  priority?: TicketPriority;
  /** Staff manually marked this ticket as waiting for the opener's reply. */
  awaitingUser?: boolean;
  status: TicketStatus;
  createdAt: number;
  firstResponseAt: number | null;
  closedAt: number | null;
  closedBy: string | null;
  closedByName: string | null;
  closeReason: string | null;
  messageCount: number;
  hasTranscript: boolean;
  /** Timestamp of the last stored message, used to calculate unread tickets. */
  lastMessageAt?: number;
  /** Author of the last stored message; your own messages never count as unread. */
  lastMessageAuthorId?: string;
};

export type TicketAttachment = {
  url: string;
  name: string;
  contentType: string | null;
};

/**
 * A message in the website ticket conversation. Web messages are relayed to
 * the private Discord thread by the bot; staff replies in that thread are
 * mirrored back here by the gateway process.
 */
export type TicketEventKind =
  | "claimed"
  | "unclaimed"
  | "transferred"
  | "escalated"
  | "helper-called"
  | "helper-removed"
  | "awaiting-user"
  | "awaiting-staff"
  | "close-request"
  | "close-request-denied"
  | "close-request-accepted";

/** A ticket message that is really a timeline event, rendered without an avatar. */
export type TicketEvent = {
  kind: TicketEventKind;
  /** Display name of the person who caused the event. */
  actorName: string;
};

/**
 * Staff actions recorded in the site-wide audit log. Ticket timeline events
 * cover a single conversation; the audit trail also captures configuration,
 * panel and changelog changes made from the dashboard.
 */
export type AuditAction =
  | "ticket.claim"
  | "ticket.unclaim"
  | "ticket.transfer"
  | "ticket.escalate"
  | "ticket.call"
  | "ticket.remove-call"
  | "ticket.awaiting"
  | "ticket.tags"
  | "ticket.close-request"
  | "ticket.close"
  | "config.save"
  | "panel.publish"
  | "panel.send"
  | "changelog.send"
  | "moderation.timeout"
  | "moderation.purge"
  | "moderation.chatmute"
  | "moderation.unchatmute"
  | "moderation.warn"
  | "moderation.clearwarnings"
  | "moderation.kick"
  | "moderation.softban"
  | "moderation.ban"
  | "moderation.tempban"
  | "moderation.unban"
  | "moderation.slowmode"
  | "moderation.nickname";

export type AuditTargetType = "ticket" | "config" | "panel" | "changelog" | "member" | "channel";

/** An immutable record of who did what, and when, on the dashboard. */
export type AuditEntry = {
  id: string;
  at: number;
  actorId: string;
  actorName: string;
  action: AuditAction;
  /** Human-readable one-line description shown in the audit log. */
  summary: string;
  targetType: AuditTargetType;
  /** Ticket id, panel name, channel id, etc. */
  targetId?: string;
  /** Display label for the target (ticket number, channel, config section). */
  targetLabel?: string;
  /** Optional structured detail for the expanded view. */
  metadata?: Record<string, string | number | boolean | null>;
};

export type TicketMessage = {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  staff: boolean;
  bot: boolean;
  content: string;
  attachments: TicketAttachment[];
  createdAt: number;
  source: "web" | "discord";
  /** Staff-only note. Never sent to Discord and hidden from the ticket opener. */
  internal?: boolean;
  event?: TicketEvent | null;
};

export type TranscriptMessage = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  bot: boolean;
  content: string;
  createdAt: number;
  attachments: { url: string; name: string; contentType: string | null }[];
};

export type StaffStat = {
  id: string;
  name: string;
  claimed: number;
  closed: number;
  handled: number;
};

export type CategoryStat = {
  id: string;
  label: string;
  total: number;
  open: number;
  closed: number;
};

export type Stats = {
  total: number;
  open: number;
  closed: number;
  claimed: number;
  unclaimed: number;
  awaitingFirstResponse: number;
  avgFirstResponseMs: number | null;
  avgResolutionMs: number | null;
  createdLast7: number;
  createdLast30: number;
  byCategory: CategoryStat[];
  byStaff: StaffStat[];
  daily: { date: string; count: number }[];
};

export const DEFAULT_CONFIG: BotConfig = {
  appName: "ServAns",
  guildId: "",
  roles: {
    adminRoleIds: ["1577028444393447594"],
    ceoRoleIds: ["1577005712947683358"],
    moderatorRoleIds: ["1577027972211286036"],
    ticketAccessRoleIds: ["1577027972211286036"],
    premiumRoleIds: [],
  },
  tickets: {
    panelChannelId: "",
    transcriptChannelId: "",
    notifyChannelId: "",
    threadChannelId: "",
    nameTemplate: "{category}-{username}-{number}",
    maxOpenPerUser: 3,
    allowUserClose: true,
    categories: [
      {
        id: "general",
        label: "General support",
        description: "Questions about ServAns, the plugin or your account.",
        emoji: "💬",
        threadChannelId: "",
        pingRoleIds: [],
        staffRoleIds: [],
        welcome:
          "Thanks for reaching out! Describe your issue below and a member of the team will be with you shortly.",
      },
      {
        id: "billing",
        label: "Billing",
        description: "Payments, invoices, refunds and Premium purchases.",
        emoji: "🧾",
        threadChannelId: "",
        pingRoleIds: [],
        staffRoleIds: [],
        welcome:
          "Please include the email or Discord account used for the purchase, and any invoice or order reference you have.",
      },
      {
        id: "bug",
        label: "Report a bug",
        description: "Something broken in the plugin, website or bot?",
        emoji: "🐛",
        threadChannelId: "",
        pingRoleIds: [],
        staffRoleIds: [],
        welcome:
          "Tell us what happened, what you expected, and how we can reproduce it. Screenshots and logs are welcome.",
      },
      {
        id: "partnership",
        label: "Partnership",
        description: "Collaborations, communities and business enquiries.",
        emoji: "🤝",
        threadChannelId: "",
        pingRoleIds: [],
        staffRoleIds: [],
        welcome:
          "Tell us a little about your project or community, and what kind of partnership you have in mind.",
      },
    ],
    tags: [
      { id: "priority", label: "Priority", color: "#ed4245" },
      { id: "bug", label: "Bug", color: "#f0b232" },
      { id: "billing", label: "Billing", color: "#23a55a" },
      { id: "feature-request", label: "Feature request", color: "#3291ff" },
      { id: "follow-up", label: "Follow up", color: "#949ba4" },
    ],
    snippets: [],
  },
  panel: {
    accentColor: "#3291ff",
    messageId: "",
    blocks: [
      { type: "text", content: "## ServAns Support" },
      {
        type: "text",
        content:
          "Need a hand? Pick the option that fits best and a private thread will be opened. Continue the conversation from this website.",
      },
      { type: "separator", spacing: "small", divider: true },
      {
        type: "select",
        placeholder: "Choose a ticket category…",
        categories: [],
      },
    ],
  },
  customPanel: {
    accentColor: "#3291ff",
    messageId: "",
    blocks: [
      { type: "text", content: "## New container" },
      {
        type: "text",
        content: "Write anything you want here, then send it to a channel.",
      },
    ],
  },
  welcome: {
    enabled: false,
    channelId: "",
    accentColor: "#3291ff",
    blocks: [
      { type: "text", content: "## Welcome to {server}, {user}!" },
      {
        type: "text",
        content:
          "Glad to have you here. Take a look around, check the rules and say hello. If you need anything, open a ticket from the support panel.",
      },
    ],
  },
  changelog: {
    channelId: "",
    premiumChannelId: "",
    pingRoleIds: [],
    premiumPingRoleIds: [],
  },
};
