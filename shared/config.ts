import { promises as fs } from "node:fs";
import path from "node:path";
import {
  DEFAULT_CONFIG,
  type BotConfig,
  type ButtonStyle,
  type PanelBlock,
  type TicketCategory,
} from "./types";

const BUTTON_STYLES: ButtonStyle[] = ["primary", "secondary", "success", "danger"];
const MAX_CATEGORIES = 20;
const MAX_BLOCKS = 20;

export function configPath(): string {
  const configured = process.env.CONFIG_PATH?.trim();
  return configured
    ? path.resolve(/* turbopackIgnore: true */ process.cwd(), configured)
    : path.join(process.cwd(), "config.json");
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function idList(value: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(value)) {
    return [...fallback];
  }
  return Array.from(
    new Set(
      value
        .map((entry) => (typeof entry === "string" || typeof entry === "number" ? String(entry).trim() : ""))
        .filter((entry) => /^\d{5,25}$/.test(entry)),
    ),
  );
}

function slug(value: unknown, fallback: string): string {
  const raw = text(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return raw || fallback;
}

function color(value: unknown, fallback: string): string {
  const raw = text(value).trim();
  return /^#?[0-9a-fA-F]{6}$/.test(raw) ? (raw.startsWith("#") ? raw : `#${raw}`).toLowerCase() : fallback;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(number)));
}

function normalizeCategory(input: unknown, index: number, usedIds: Set<string>): TicketCategory {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  let id = slug(raw.id ?? raw.label, `category-${index + 1}`);
  if (usedIds.has(id)) {
    id = `${id}-${index + 1}`.slice(0, 40);
  }
  usedIds.add(id);
  const style = BUTTON_STYLES.includes(raw.buttonStyle as ButtonStyle)
    ? (raw.buttonStyle as ButtonStyle)
    : "primary";
  return {
    id,
    label: text(raw.label, `Category ${index + 1}`).trim().slice(0, 80) || `Category ${index + 1}`,
    description: text(raw.description).slice(0, 300),
    emoji: text(raw.emoji).trim().slice(0, 64),
    channelCategoryId: /^\d{5,25}$/.test(text(raw.channelCategoryId).trim())
      ? text(raw.channelCategoryId).trim()
      : "",
    pingRoleIds: idList(raw.pingRoleIds),
    staffRoleIds: idList(raw.staffRoleIds),
    buttonStyle: style,
    welcome: text(raw.welcome).slice(0, 1500),
  };
}

function normalizeBlock(input: unknown): PanelBlock | null {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  switch (raw.type) {
    case "text":
      return { type: "text", content: text(raw.content).slice(0, 4000) };
    case "separator":
      return {
        type: "separator",
        spacing: raw.spacing === "large" ? "large" : "small",
        divider: raw.divider !== false,
      };
    case "section": {
      const thumbnail = text(raw.thumbnail).trim();
      return {
        type: "section",
        content: text(raw.content).slice(0, 4000),
        thumbnail: /^https?:\/\//i.test(thumbnail) ? thumbnail.slice(0, 500) : "",
      };
    }
    case "gallery": {
      const items = Array.isArray(raw.items) ? raw.items : [];
      return {
        type: "gallery",
        items: items
          .map((item) => {
            const entry = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
            const url = text(entry.url).trim();
            return {
              url: /^https?:\/\//i.test(url) ? url.slice(0, 500) : "",
              description: text(entry.description).slice(0, 200),
            };
          })
          .filter((item) => item.url.length > 0)
          .slice(0, 10),
      };
    }
    case "buttons": {
      const wanted = Array.isArray(raw.categories)
        ? raw.categories.map((entry) => slug(entry, "")).filter(Boolean)
        : [];
      return { type: "buttons", categories: wanted };
    }
    default:
      return null;
  }
}

/**
 * Merges an arbitrary JSON value with the defaults and strips anything that
 * would make Discord reject the panel or the ticket configuration.
 */
export function normalizeConfig(input: unknown): BotConfig {
  const fallback = clone(DEFAULT_CONFIG);
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rawRoles = (raw.roles && typeof raw.roles === "object" ? raw.roles : {}) as Record<string, unknown>;
  const rawTickets = (raw.tickets && typeof raw.tickets === "object" ? raw.tickets : {}) as Record<
    string,
    unknown
  >;
  const rawPanel = (raw.panel && typeof raw.panel === "object" ? raw.panel : {}) as Record<string, unknown>;

  const usedIds = new Set<string>();
  const categories = (Array.isArray(rawTickets.categories) ? rawTickets.categories : fallback.tickets.categories)
    .slice(0, MAX_CATEGORIES)
    .map((entry, index) => normalizeCategory(entry, index, usedIds));

  const blocks = (Array.isArray(rawPanel.blocks) ? rawPanel.blocks : fallback.panel.blocks)
    .map(normalizeBlock)
    .filter((block): block is PanelBlock => block !== null)
    .slice(0, MAX_BLOCKS);
  if (blocks.length === 0) {
    blocks.push({ type: "text", content: "## Support" }, { type: "buttons", categories: [] });
  }

  const config: BotConfig = {
    appName: text(raw.appName, fallback.appName).trim().slice(0, 60) || fallback.appName,
    guildId: /^\d{5,25}$/.test(text(raw.guildId).trim()) ? text(raw.guildId).trim() : "",
    roles: {
      adminRoleIds: idList(rawRoles.adminRoleIds, fallback.roles.adminRoleIds),
      ceoRoleIds: idList(rawRoles.ceoRoleIds, fallback.roles.ceoRoleIds),
      moderatorRoleIds: idList(rawRoles.moderatorRoleIds, fallback.roles.moderatorRoleIds),
      ticketAccessRoleIds: idList(rawRoles.ticketAccessRoleIds, fallback.roles.ticketAccessRoleIds),
    },
    tickets: {
      panelChannelId: /^\d{5,25}$/.test(text(rawTickets.panelChannelId).trim())
        ? text(rawTickets.panelChannelId).trim()
        : "",
      transcriptChannelId: /^\d{5,25}$/.test(text(rawTickets.transcriptChannelId).trim())
        ? text(rawTickets.transcriptChannelId).trim()
        : "",
      defaultChannelCategoryId: /^\d{5,25}$/.test(text(rawTickets.defaultChannelCategoryId).trim())
        ? text(rawTickets.defaultChannelCategoryId).trim()
        : "",
      nameTemplate: text(rawTickets.nameTemplate, fallback.tickets.nameTemplate).trim().slice(0, 80) || "ticket-{number}",
      maxOpenPerUser: clampInt(rawTickets.maxOpenPerUser, fallback.tickets.maxOpenPerUser, 1, 25),
      allowUserClose: rawTickets.allowUserClose !== false,
      categories,
    },
    panel: {
      accentColor: color(rawPanel.accentColor, fallback.panel.accentColor),
      blocks,
    },
  };

  // The buttons block must only reference real categories (an empty list
  // means "show every category").
  for (const block of config.panel.blocks) {
    if (block.type === "buttons") {
      const ids = new Set(categories.map((category) => category.id));
      block.categories = block.categories.filter((id) => ids.has(id));
    }
  }

  return config;
}

export async function readConfig(): Promise<BotConfig> {
  try {
    const raw = await fs.readFile(configPath(), "utf8");
    return normalizeConfig(JSON.parse(raw));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return clone(DEFAULT_CONFIG);
    }
    console.error("[config] Could not read config.json:", error);
    return clone(DEFAULT_CONFIG);
  }
}

/** Writes the config atomically so the bot never reads a half-written file. */
export async function writeConfig(input: unknown): Promise<BotConfig> {
  const config = normalizeConfig(input);
  const target = configPath();
  await fs.mkdir(path.dirname(target), { recursive: true });
  const payload = `${JSON.stringify(config, null, 2)}\n`;
  const temporary = `${target}.${process.pid}.tmp`;
  try {
    await fs.writeFile(temporary, payload, "utf8");
    await fs.rename(temporary, target);
  } catch (error) {
    // Docker bind mounts (and some network volumes) cannot rename over the
    // mounted file, so fall back to writing it in place.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EXDEV" || code === "EBUSY" || code === "EPERM" || code === "EACCES") {
      await fs.writeFile(target, payload, "utf8");
      await fs.rm(temporary, { force: true }).catch(() => undefined);
    } else {
      throw error;
    }
  }
  return config;
}

export function isValidDiscordId(value: string): boolean {
  return /^\d{5,25}$/.test(value.trim());
}
