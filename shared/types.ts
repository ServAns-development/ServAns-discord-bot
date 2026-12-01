/**
 * Shared domain types for the Discord bot and the Next.js dashboard.
 * This file must stay free of Node.js imports: the browser imports these types
 * (and `DEFAULT_CONFIG`) from the container editor.
 */

export type ButtonStyle = "primary" | "secondary" | "success" | "danger";

export type TicketCategory = {
  /** Stable id used in button custom ids and stored tickets. */
  id: string;
  label: string;
  description: string;
  /** Unicode emoji or a custom emoji in `<:name:id>` form. */
  emoji: string;
  /** Discord channel category where the ticket channel is created. */
  channelCategoryId: string;
  /** Roles mentioned when a ticket is opened. */
  pingRoleIds: string[];
  /** Extra roles that can see and handle this category. */
  staffRoleIds: string[];
  buttonStyle: ButtonStyle;
  /** Shown at the top of the new ticket channel. */
  welcome: string;
};

export type PanelBlock =
  | { type: "text"; content: string }
  | { type: "separator"; spacing: "small" | "large"; divider: boolean }
  | { type: "section"; content: string; thumbnail: string }
  | { type: "gallery"; items: { url: string; description: string }[] }
  | { type: "buttons"; categories: string[] };

export type PanelConfig = {
  accentColor: string;
  blocks: PanelBlock[];
};

export type RolesConfig = {
  /** Administrators: full access, including the container editor and statistics. */
  adminRoleIds: string[];
  /** CEOs: same full access as administrators. */
  ceoRoleIds: string[];
  /** Discord moderators: handle tickets, no editor or statistics access. */
  moderatorRoleIds: string[];
  /** Any additional role IDs that may access the tickets dashboard. */
  ticketAccessRoleIds: string[];
};

export type TicketsConfig = {
  /** Channel where the ticket panel lives. */
  panelChannelId: string;
  /** Channel that receives HTML transcripts when tickets close. */
  transcriptChannelId: string;
  /** Fallback Discord channel category for new tickets. */
  defaultChannelCategoryId: string;
  /** Supports {number}, {username} and {category}. */
  nameTemplate: string;
  maxOpenPerUser: number;
  allowUserClose: boolean;
  categories: TicketCategory[];
};

export type BotConfig = {
  appName: string;
  guildId: string;
  roles: RolesConfig;
  tickets: TicketsConfig;
  panel: PanelConfig;
};

export type TicketStatus = "open" | "closed";

export type TicketRecord = {
  id: string;
  number: number;
  guildId: string;
  channelId: string;
  messageId: string;
  categoryId: string;
  categoryLabel: string;
  userId: string;
  username: string;
  userAvatar: string | null;
  claimedBy: string | null;
  claimedByName: string | null;
  status: TicketStatus;
  createdAt: number;
  firstResponseAt: number | null;
  closedAt: number | null;
  closedBy: string | null;
  closedByName: string | null;
  closeReason: string | null;
  messageCount: number;
  hasTranscript: boolean;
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
  },
  tickets: {
    panelChannelId: "",
    transcriptChannelId: "",
    defaultChannelCategoryId: "",
    nameTemplate: "ticket-{number}",
    maxOpenPerUser: 3,
    allowUserClose: true,
    categories: [
      {
        id: "general",
        label: "General support",
        description: "Questions about ServAns, the plugin or your account.",
        emoji: "💬",
        channelCategoryId: "",
        pingRoleIds: [],
        staffRoleIds: [],
        buttonStyle: "primary",
        welcome:
          "Thanks for reaching out! Describe your issue below and a member of the team will be with you shortly.",
      },
      {
        id: "billing",
        label: "Billing",
        description: "Payments, invoices, refunds and Premium purchases.",
        emoji: "🧾",
        channelCategoryId: "",
        pingRoleIds: [],
        staffRoleIds: [],
        buttonStyle: "secondary",
        welcome:
          "Please include the email or Discord account used for the purchase, and any invoice or order reference you have.",
      },
      {
        id: "bug",
        label: "Report a bug",
        description: "Something broken in the plugin, website or bot?",
        emoji: "🐛",
        channelCategoryId: "",
        pingRoleIds: [],
        staffRoleIds: [],
        buttonStyle: "danger",
        welcome:
          "Tell us what happened, what you expected, and how we can reproduce it. Screenshots and logs are welcome.",
      },
      {
        id: "partnership",
        label: "Partnership",
        description: "Collaborations, communities and business enquiries.",
        emoji: "🤝",
        channelCategoryId: "",
        pingRoleIds: [],
        staffRoleIds: [],
        buttonStyle: "success",
        welcome:
          "Tell us a little about your project or community, and what kind of partnership you have in mind.",
      },
    ],
  },
  panel: {
    accentColor: "#3291ff",
    blocks: [
      { type: "text", content: "## ServAns Support" },
      {
        type: "text",
        content:
          "Need a hand? Pick the option that fits best and a private channel will be opened for you. Our team will be with you as soon as possible.",
      },
      { type: "separator", spacing: "small", divider: true },
      { type: "buttons", categories: [] },
    ],
  },
};
