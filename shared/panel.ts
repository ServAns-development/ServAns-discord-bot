import type { BotConfig, ButtonStyle, TicketCategory, TicketRecord } from "./types";

export const COMPONENT = {
  ACTION_ROW: 1,
  BUTTON: 2,
  SECTION: 9,
  TEXT_DISPLAY: 10,
  THUMBNAIL: 11,
  MEDIA_GALLERY: 12,
  SEPARATOR: 14,
  CONTAINER: 17,
} as const;

export const BUTTON_STYLE: Record<ButtonStyle, number> = {
  primary: 1,
  secondary: 2,
  success: 3,
  danger: 4,
};

export const MESSAGE_FLAG_COMPONENTS_V2 = 1 << 15;
export const MESSAGE_FLAG_EPHEMERAL = 1 << 6;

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

export function buttonStyleValue(style: ButtonStyle | undefined): number {
  return style ? BUTTON_STYLE[style] ?? 1 : 1;
}

function textDisplay(content: string): Record<string, unknown> {
  return { type: COMPONENT.TEXT_DISPLAY, content: content.slice(0, 4000) };
}

function categoryButton(category: TicketCategory): Record<string, unknown> {
  const button: Record<string, unknown> = {
    type: COMPONENT.BUTTON,
    style: buttonStyleValue(category.buttonStyle),
    label: category.label.slice(0, 80),
    custom_id: `ticket_open:${category.id}`.slice(0, 100),
  };
  const emoji = parseEmoji(category.emoji);
  if (emoji) {
    button.emoji = emoji;
  }
  return button;
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }
  return rows;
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

/**
 * Builds the Components V2 payload for the ticket panel. The result is the
 * `components` array for a single message containing one container.
 */
export function renderPanelComponents(config: BotConfig): Record<string, unknown>[] {
  const inner: Record<string, unknown>[] = [];

  for (const block of config.panel.blocks) {
    switch (block.type) {
      case "text":
        if (block.content.trim()) {
          inner.push(textDisplay(block.content));
        }
        break;
      case "separator":
        inner.push({
          type: COMPONENT.SEPARATOR,
          divider: block.divider,
          spacing: block.spacing === "large" ? 2 : 1,
        });
        break;
      case "section": {
        const content = block.content.trim();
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
              ...(item.description ? { description: item.description.slice(0, 1024) } : {}),
            })),
          });
        }
        break;
      }
      case "buttons": {
        const categories = selectedCategories(block.categories, config);
        if (categories.length === 0) {
          inner.push({
            type: COMPONENT.ACTION_ROW,
            components: [
              {
                type: COMPONENT.BUTTON,
                style: 2,
                label: "No ticket categories configured",
                custom_id: "ticket_noop",
                disabled: true,
              },
            ],
          });
          break;
        }
        for (const row of chunk(categories, 5)) {
          inner.push({
            type: COMPONENT.ACTION_ROW,
            components: row.map(categoryButton),
          });
        }
        break;
      }
    }
  }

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

export type TicketMessageOptions = {
  claimedByName?: string | null;
  viewerIsStaff?: boolean;
  closed?: boolean;
};

/**
 * The message posted inside a freshly opened ticket channel. The buttons are
 * handled by the bot; `ticketId` is stored with the ticket record.
 */
export function renderTicketComponents(
  config: BotConfig,
  ticket: Pick<
    TicketRecord,
    "id" | "number" | "categoryId" | "categoryLabel" | "userId" | "createdAt"
  >,
  options: TicketMessageOptions = {},
): Record<string, unknown>[] {
  const category = config.tickets.categories.find((entry) => entry.id === ticket.categoryId);
  const number = String(ticket.number).padStart(4, "0");
  const claimedByName = options.claimedByName ?? null;
  const status = options.closed
    ? "🔒 Closed"
    : claimedByName
      ? `🙋 Claimed by **${claimedByName}**`
      : "🕓 Waiting for a team member";

  const inner: Record<string, unknown>[] = [
    textDisplay(`## Ticket #${number} · ${ticket.categoryLabel}`),
    textDisplay(
      `**Opened by** <@${ticket.userId}>\n**Opened** <t:${Math.floor(ticket.createdAt / 1000)}:R> · **Status** ${status}`,
    ),
    { type: COMPONENT.SEPARATOR, divider: true, spacing: 1 },
    textDisplay(
      (category?.welcome || category?.description || "Thanks for reaching out. A team member will be with you shortly.").slice(
        0,
        4000,
      ),
    ),
  ];

  if (!options.closed) {
    const row: Record<string, unknown>[] = [];
    if (!claimedByName) {
      row.push({
        type: COMPONENT.BUTTON,
        style: 3,
        label: "Claim ticket",
        custom_id: `ticket_claim:${ticket.id}`.slice(0, 100),
      });
    }
    row.push({
      type: COMPONENT.BUTTON,
      style: 4,
      label: "Close ticket",
      custom_id: `ticket_close:${ticket.id}`.slice(0, 100),
    });
    inner.push({ type: COMPONENT.ACTION_ROW, components: row });
  }

  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt(config.panel.accentColor),
      components: inner,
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
