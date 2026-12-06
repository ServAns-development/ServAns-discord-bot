import type { BotConfig, PanelBlock, TicketCategory, TicketRecord } from "./types";

export const COMPONENT = {
  ACTION_ROW: 1,
  BUTTON: 2,
  STRING_SELECT: 3,
  SECTION: 9,
  TEXT_DISPLAY: 10,
  THUMBNAIL: 11,
  MEDIA_GALLERY: 12,
  FILE: 13,
  SEPARATOR: 14,
  CONTAINER: 17,
} as const;

export const MESSAGE_FLAG_COMPONENTS_V2 = 1 << 15;
export const MESSAGE_FLAG_EPHEMERAL = 1 << 6;

/** Gold accent used to make premium-priority tickets stand out in Discord. */
export const PREMIUM_ACCENT = 0xf0b232;

export const TICKET_SELECT_ID = "ticket_open";

export function hexToInt(value: string): number {
  const parsed = Number.parseInt(value.replace(/^#/, ""), 16);
  return Number.isFinite(parsed) ? parsed & 0xffffff : 0x3291ff;
}

export function parseEmoji(value: string): Record<string, unknown> | undefined {
  const raw = value.trim();
  if (!raw) {
    return undefined;
  }
  const custom = raw.match(/^<(a?):([a-zA-Z0-9_]{2,32}):(\d{5,25})>$/);
  if (custom) {
    return { name: custom[2], id: custom[3], animated: custom[1] === "a" };
  }
  return { name: raw };
}

function textDisplay(content: string): Record<string, unknown> {
  return { type: COMPONENT.TEXT_DISPLAY, content: content.slice(0, 4000) };
}

export function selectedCategories(
  blockCategories: string[],
  config: BotConfig,
): TicketCategory[] {
  const all = config.tickets.categories;
  if (blockCategories.length === 0) {
    return all;
  }
  const wanted = new Set(blockCategories);
  return all.filter((category) => wanted.has(category.id));
}

type TextReplacer = (value: string) => string;

const identity: TextReplacer = (value) => value;

/**
 * Builds the inner Components V2 blocks shared by the panel and the welcome
 * message. Ticket select menus are only rendered for the panel.
 */
function renderBlocks(
  blocks: PanelBlock[],
  config: BotConfig,
  replace: TextReplacer = identity,
): Record<string, unknown>[] {
  const inner: Record<string, unknown>[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case "text": {
        const content = replace(block.content).trim();
        if (content) {
          inner.push(textDisplay(content));
        }
        break;
      }
      case "separator":
        inner.push({
          type: COMPONENT.SEPARATOR,
          divider: block.divider,
          spacing: block.spacing === "large" ? 2 : 1,
        });
        break;
      case "section": {
        const content = replace(block.content).trim();
        if (!content) {
          break;
        }
        const section: Record<string, unknown> = {
          type: COMPONENT.SECTION,
          components: [textDisplay(content)],
        };
        if (block.thumbnail) {
          section.accessory = {
            type: COMPONENT.THUMBNAIL,
            media: { url: block.thumbnail },
          };
        }
        inner.push(section);
        break;
      }
      case "gallery": {
        const items = block.items.filter((item) => item.url);
        if (items.length > 0) {
          inner.push({
            type: COMPONENT.MEDIA_GALLERY,
            items: items.map((item) => ({
              media: { url: item.url },
              ...(item.description
                ? { description: replace(item.description).slice(0, 1024) }
                : {}),
            })),
          });
        }
        break;
      }
      case "button": {
        const label = replace(block.label).trim().slice(0, 80);
        if (!label) {
          break;
        }
        const button: Record<string, unknown> = {
          type: COMPONENT.BUTTON,
          label,
        };
        if (block.action === "link") {
          if (!block.url) {
            break;
          }
          button.style = 5;
          button.url = block.url.slice(0, 500);
        } else {
          const category = config.tickets.categories.find(
            (entry) => entry.id === block.categoryId,
          );
          button.style = 1;
          if (category) {
            button.custom_id = `ticket_open:${category.id}`.slice(0, 100);
          } else {
            button.custom_id = "ticket_open";
            button.disabled = true;
          }
        }
        inner.push({ type: COMPONENT.ACTION_ROW, components: [button] });
        break;
      }
      case "select": {
        const categories = selectedCategories(block.categories, config);
        if (categories.length === 0) {
          inner.push({
            type: COMPONENT.ACTION_ROW,
            components: [
              {
                type: COMPONENT.STRING_SELECT,
                custom_id: TICKET_SELECT_ID,
                placeholder: "No ticket categories configured",
                options: [{ label: "No categories", value: "none" }],
                disabled: true,
                min_values: 1,
                max_values: 1,
              },
            ],
          });
          break;
        }
        inner.push({
          type: COMPONENT.ACTION_ROW,
          components: [
            {
              type: COMPONENT.STRING_SELECT,
              custom_id: TICKET_SELECT_ID,
              placeholder: block.placeholder.slice(0, 150),
              min_values: 1,
              max_values: 1,
              options: categories.slice(0, 25).map((category) => {
                const option: Record<string, unknown> = {
                  label: category.label.slice(0, 100),
                  value: category.id.slice(0, 100),
                };
                if (category.description) {
                  option.description = category.description.slice(0, 100);
                }
                const emoji = parseEmoji(category.emoji);
                if (emoji) {
                  option.emoji = emoji;
                }
                return option;
              }),
            },
          ],
        });
        break;
      }
    }
  }

  return inner;
}

/**
 * Builds the Components V2 payload for the ticket panel. The result is the
 * `components` array for a single message containing one container.
 */
export function renderPanelComponents(config: BotConfig): Record<string, unknown>[] {
  const inner = renderBlocks(config.panel.blocks, config);
  if (!inner.some((component) => component.type === COMPONENT.TEXT_DISPLAY)) {
    inner.unshift(textDisplay("## Support"));
  }
  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt(config.panel.accentColor),
      components: inner,
    },
  ];
}

export type WelcomeMember = {
  id: string;
  username: string;
  displayName: string;
  memberCount?: number;
};

/** Builds the welcome container sent when a member joins the server. */
export function renderWelcomeComponents(
  config: BotConfig,
  member: WelcomeMember,
): Record<string, unknown>[] {
  const replacements: Record<string, string> = {
    "{user}": `<@${member.id}>`,
    "{username}": member.username,
    "{displayName}": member.displayName,
    "{server}": config.appName,
    "{memberCount}": String(member.memberCount ?? ""),
  };
  const replace: TextReplacer = (value) =>
    Object.entries(replacements).reduce(
      (result, [token, replacement]) => result.split(token).join(replacement),
      value,
    );
  const inner = renderBlocks(config.welcome.blocks, config, replace);
  if (inner.length === 0) {
    inner.push(textDisplay(`## Welcome to ${config.appName}, <@${member.id}>!`));
  }
  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt(config.welcome.accentColor),
      components: inner,
    },
  ];
}

export type TicketMessageOptions = {
  claimedByName?: string | null;
  awaitingUser?: boolean;
  viewerIsStaff?: boolean;
  closed?: boolean;
  websiteUrl?: string | null;
};

/**
 * The message posted inside a freshly opened ticket thread. The buttons are
 * handled by the bot; `ticketId` is stored with the ticket record.
 */
export function renderTicketComponents(
  config: BotConfig,
  ticket: Pick<
    TicketRecord,
    "id" | "number" | "categoryId" | "categoryLabel" | "userId" | "createdAt" | "priority"
  >,
  options: TicketMessageOptions = {},
): Record<string, unknown>[] {
  const category = config.tickets.categories.find((entry) => entry.id === ticket.categoryId);
  const number = String(ticket.number).padStart(4, "0");
  const premium = ticket.priority === "premium";
  const claimedByName = options.claimedByName ?? null;
  const status = options.closed
    ? "🔒 Closed"
    : options.awaitingUser
      ? "⏳ Awaiting user"
      : claimedByName
        ? `🙋 Claimed by **${claimedByName}**`
        : "🕓 Waiting for a team member";

  const lines = [
    `**Opened by** <@${ticket.userId}>`,
    `**Opened** <t:${Math.floor(ticket.createdAt / 1000)}:R> · **Status** ${status}`,
  ];
  if (premium) {
    lines.unshift("⭐ **PREMIUM PRIORITY** · this member receives priority support");
  }
  if (options.websiteUrl) {
    lines.push(
      `**Conversation** Reply here in the thread — staff answer from the [website](${options.websiteUrl}).`,
    );
  }

  const inner: Record<string, unknown>[] = [
    textDisplay(
      premium
        ? `## ⭐ Ticket #${number} · ${ticket.categoryLabel}`
        : `## Ticket #${number} · ${ticket.categoryLabel}`,
    ),
    textDisplay(lines.join("\n")),
    { type: COMPONENT.SEPARATOR, divider: true, spacing: 1 },
    textDisplay(
      (category?.welcome || category?.description || "Thanks for reaching out. A team member will be with you shortly.").slice(
        0,
        4000,
      ),
    ),
  ];

  if (!options.closed) {
    // Claiming happens from the dashboard; staff are not thread members until
    // they claim, so a claim button in the thread would be unusable.
    inner.push({
      type: COMPONENT.ACTION_ROW,
      components: [
        {
          type: COMPONENT.BUTTON,
          style: 4,
          label: "Close ticket",
          custom_id: `ticket_close:${ticket.id}`.slice(0, 100),
        },
      ],
    });
  }

  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: premium ? PREMIUM_ACCENT : hexToInt(config.panel.accentColor),
      components: inner,
    },
  ];
}

/**
 * Container posted in the notification channel when a ticket is opened. Staff
 * cannot see the private thread until they claim the ticket, so this is the
 * message that tells them a new ticket exists and pings the category roles.
 */
export function renderNewTicketComponents(
  config: BotConfig,
  ticket: Pick<
    TicketRecord,
    "id" | "number" | "categoryId" | "categoryLabel" | "userId" | "createdAt" | "username" | "priority"
  >,
  category: TicketCategory,
  options: { websiteUrl?: string | null; roleIds?: string[] } = {},
): Record<string, unknown>[] {
  const number = String(ticket.number).padStart(4, "0");
  const premium = ticket.priority === "premium";
  const lines = [
    ...(premium ? ["⭐ **PREMIUM PRIORITY** · priority support"] : []),
    `**Opened by** <@${ticket.userId}>`,
    `**Opened** <t:${Math.floor(ticket.createdAt / 1000)}:R>`,
    `**Category** ${ticket.categoryLabel}`,
    `**Ticket ID** \`${ticket.id}\``,
  ];
  if (options.websiteUrl) {
    lines.push(`[Open it in the dashboard](${options.websiteUrl})`);
  }
  const roleIds = options.roleIds ?? [];
  if (roleIds.length > 0) {
    lines.push(roleIds.map((roleId) => `<@&${roleId}>`).join(" "));
  }

  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: premium ? PREMIUM_ACCENT : hexToInt(config.panel.accentColor),
      components: [
        textDisplay(
          premium
            ? `## ⭐ PREMIUM · New ticket #${number} · ${ticket.categoryLabel}`
            : `## 📨 New ticket #${number} · ${ticket.categoryLabel}`,
        ),
        textDisplay(lines.join("\n")),
      ],
    },
  ];
}

/**
 * Container posted in the transcript channel when a ticket closes. It includes
 * the people involved, the tags, the ticket metadata, a dashboard link and the
 * attached HTML transcript file.
 */
export function renderTranscriptComponents(
  config: BotConfig,
  ticket: Pick<
    TicketRecord,
    | "id"
    | "number"
    | "categoryId"
    | "categoryLabel"
    | "userId"
    | "username"
    | "claimedByName"
    | "closeReason"
    | "tags"
    | "createdAt"
    | "priority"
  >,
  options: {
    closedByName: string;
    closedAt: number;
    filename: string;
    websiteUrl?: string | null;
  },
): Record<string, unknown>[] {
  const number = String(ticket.number).padStart(4, "0");
  const premium = ticket.priority === "premium";
  const tagLabels = (ticket.tags ?? [])
    .map((id) => config.tickets.tags.find((tag) => tag.id === id)?.label)
    .filter((label): label is string => Boolean(label));
  const lines = [
    ...(premium ? ["⭐ **PREMIUM PRIORITY** · priority support"] : []),
    `**Opened by** <@${ticket.userId}> · <t:${Math.floor(ticket.createdAt / 1000)}:R>`,
    `**Claimed by** ${ticket.claimedByName ? `**${ticket.claimedByName}**` : "Unclaimed"}`,
    `**Closed by** **${options.closedByName}** · <t:${Math.floor(options.closedAt / 1000)}:F>`,
    `**Category** ${ticket.categoryLabel}`,
    `**Tags** ${tagLabels.length > 0 ? tagLabels.join(", ") : "None"}`,
    `**Ticket ID** \`${ticket.id}\``,
  ];
  if (ticket.closeReason) {
    lines.push(`**Close reason** ${ticket.closeReason}`);
  }
  if (options.websiteUrl) {
    lines.push(`[View ticket in the dashboard](${options.websiteUrl})`);
  }

  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: premium ? PREMIUM_ACCENT : hexToInt(config.panel.accentColor),
      components: [
        textDisplay(
          premium
            ? `## ⭐ Ticket #${number} · ${ticket.categoryLabel}`
            : `## 🗂 Ticket #${number} · ${ticket.categoryLabel}`,
        ),
        textDisplay(lines.join("\n")),
        { type: COMPONENT.SEPARATOR, divider: true, spacing: 1 },
        {
          type: COMPONENT.FILE,
          file: { url: `attachment://${options.filename}` },
        },
      ],
    },
  ];
}

/**
 * Container posted in the thread when staff ask the opener to close the
 * ticket. The opener confirms or declines with the buttons underneath.
 */
export function renderCloseRequestComponents(
  config: BotConfig,
  ticket: Pick<TicketRecord, "id" | "number" | "closeRequest">,
): Record<string, unknown>[] {
  const request = ticket.closeRequest;
  const reason = request?.reason?.trim() || "No reason was provided.";
  const requestedBy = request?.requestedByName ?? "A team member";
  const requestedAt = request?.requestedAt ?? 0;
  const number = String(ticket.number).padStart(4, "0");

  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt(config.panel.accentColor),
      components: [
        textDisplay(`## Close ticket #${number}?`),
        textDisplay(`${requestedBy} has asked to close this ticket.\n**Reason:** ${reason}`),
        { type: COMPONENT.SEPARATOR, divider: true, spacing: 1 },
        textDisplay(
          "If your issue is solved, confirm below. If you still need help, keep the ticket open and reply in this thread.",
        ),
        {
          type: COMPONENT.ACTION_ROW,
          components: [
            {
              type: COMPONENT.BUTTON,
              style: 4,
              label: "Confirm close",
              custom_id: `ticket_cr_accept:${ticket.id}:${requestedAt}`.slice(0, 100),
            },
            {
              type: COMPONENT.BUTTON,
              style: 2,
              label: "Keep open",
              custom_id: `ticket_cr_decline:${ticket.id}:${requestedAt}`.slice(0, 100),
            },
          ],
        },
      ],
    },
  ];
}

/** Small Components V2 notice used for interaction replies. */
export function renderNotice(
  title: string,
  body: string,
  color = "#3291ff",
): Record<string, unknown>[] {
  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt(color),
      components: [
        textDisplay(`### ${title}`),
        textDisplay(body),
      ],
    },
  ];
}

/** Escapes Discord markdown so member names cannot break a container's formatting. */
function escapeName(value: string): string {
  return value.replace(/([*_`~|\\])/g, "\\$1");
}

/** Container posted in the ticket thread when a staff member claims it. */
export function renderClaimComponents(actorName: string): Record<string, unknown>[] {
  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt("#3ba55d"),
      components: [
        textDisplay("### ✅ Ticket claimed"),
        textDisplay(`**${escapeName(actorName)}** is now handling this ticket.`),
      ],
    },
  ];
}

/** Container posted in the ticket thread when a claim is released. */
export function renderUnclaimComponents(actorName: string): Record<string, unknown>[] {
  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt("#faa61a"),
      components: [
        textDisplay("### 🔓 Claim released"),
        textDisplay(
          `**${escapeName(actorName)}** released this ticket. It is unclaimed again.`,
        ),
      ],
    },
  ];
}

/** Container posted when a staff member calls a helper into the ticket. */
export function renderHelperAddedComponents(
  actorName: string,
  targetId: string,
): Record<string, unknown>[] {
  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt("#3291ff"),
      components: [
        textDisplay("### 🔔 Helper called in"),
        textDisplay(
          `**${escapeName(actorName)}** called <@${targetId}> in to help with this ticket.`,
        ),
      ],
    },
  ];
}

/** Container posted when a helper is removed from the ticket or leaves it. */
export function renderHelperRemovedComponents(
  actorName: string,
  targetId: string,
  self: boolean,
): Record<string, unknown>[] {
  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt("#747f8d"),
      components: [
        textDisplay(self ? "### 👋 Helper left" : "### 👋 Helper removed"),
        textDisplay(
          self
            ? `**${escapeName(actorName)}** left the ticket.`
            : `**${escapeName(actorName)}** removed <@${targetId}> from the ticket.`,
        ),
      ],
    },
  ];
}

/** Container DMed to the ticket opener when their ticket is closed. */
export function renderTicketClosedDm(
  ticket: Pick<TicketRecord, "number" | "categoryLabel" | "closeReason">,
  options: { closedByName: string; websiteUrl?: string | null },
): Record<string, unknown>[] {
  const number = String(ticket.number).padStart(4, "0");
  const lines = [
    `Your ticket **#${number} · ${escapeName(ticket.categoryLabel)}** was closed by **${escapeName(
      options.closedByName,
    )}**.`,
  ];
  if (ticket.closeReason) {
    lines.push(`**Reason** ${ticket.closeReason}`);
  }
  if (options.websiteUrl) {
    lines.push(
      `You can read the conversation any time in the [dashboard](${options.websiteUrl}).`,
    );
  }
  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt("#3ba55d"),
      components: [
        textDisplay("### 🎫 Ticket closed"),
        textDisplay(lines.join("\n\n")),
      ],
    },
  ];
}
