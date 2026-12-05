import { promises as fs } from "node:fs";
import path from "node:path";
import { getMongoDb, mongoEnabled } from "./mongo";
import {
  DEFAULT_CONFIG,
  type BotConfig,
  type PanelBlock,
  type TicketCategory,
  type TicketSnippet,
  type TicketTag,
} from "./types";

const MAX_CATEGORIES = 20;
const MAX_TAGS = 30;
const MAX_SNIPPETS = 50;
const MAX_BLOCKS = 20;
const TAG_COLORS = ["#3291ff", "#23a55a", "#f0b232", "#ed4245", "#eb459e", "#9b59b6"];
const CONFIG_COLLECTION = "config";
const CONFIG_DOC_ID = "bot";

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

function channelId(value: unknown): string {
  const raw = text(value).trim();
  return /^\d{5,25}$/.test(raw) ? raw : "";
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
  return {
    id,
    label: text(raw.label, `Category ${index + 1}`).trim().slice(0, 80) || `Category ${index + 1}`,
    description: text(raw.description).slice(0, 300),
    emoji: text(raw.emoji).trim().slice(0, 64),
    threadChannelId: /^\d{5,25}$/.test(text(raw.threadChannelId).trim())
      ? text(raw.threadChannelId).trim()
      : "",
    pingRoleIds: idList(raw.pingRoleIds),
    staffRoleIds: idList(raw.staffRoleIds),
    welcome: text(raw.welcome).slice(0, 1500),
  };
}

function normalizeTag(input: unknown, index: number, usedIds: Set<string>): TicketTag {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  let id = slug(raw.id ?? raw.label, `tag-${index + 1}`);
  if (usedIds.has(id)) {
    id = `${id}-${index + 1}`.slice(0, 40);
  }
  usedIds.add(id);
  return {
    id,
    label: text(raw.label, `Tag ${index + 1}`).trim().slice(0, 40) || `Tag ${index + 1}`,
    color: color(raw.color, TAG_COLORS[index % TAG_COLORS.length]),
  };
}

function normalizeSnippet(
  input: unknown,
  index: number,
  usedIds: Set<string>,
): TicketSnippet {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  let id = slug(raw.id ?? raw.label, `snippet-${index + 1}`);
  if (usedIds.has(id)) {
    id = `${id}-${index + 1}`.slice(0, 40);
  }
  usedIds.add(id);
  return {
    id,
    label:
      text(raw.label, `Snippet ${index + 1}`).trim().slice(0, 60) ||
      `Snippet ${index + 1}`,
    content: text(raw.content).slice(0, 2000),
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
    case "select":
    case "buttons": {
      // "buttons" is the old name; existing configurations are migrated to a
      // dropdown automatically the next time they are read.
      const wanted = Array.isArray(raw.categories)
        ? raw.categories.map((entry) => slug(entry, "")).filter(Boolean)
        : [];
      return {
        type: "select",
        placeholder: text(raw.placeholder, "Choose a ticket category…").slice(0, 150) || "Choose a ticket category…",
        categories: wanted,
      };
    }
    case "button": {
      const url = text(raw.url).trim();
      return {
        type: "button",
        label: text(raw.label, "Open a ticket").trim().slice(0, 80) || "Open a ticket",
        action: raw.action === "link" ? "link" : "ticket",
        categoryId: slug(raw.categoryId, ""),
        url: /^https?:\/\//i.test(url) ? url.slice(0, 500) : "",
      };
    }
    default:
      return null;
  }
}

function normalizeBlocks(input: unknown, fallback: PanelBlock[]): PanelBlock[] {
  const source = Array.isArray(input) ? input : fallback;
  return source
    .map(normalizeBlock)
    .filter((block): block is PanelBlock => block !== null)
    .slice(0, MAX_BLOCKS);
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
  const rawCustom = (raw.customPanel && typeof raw.customPanel === "object"
    ? raw.customPanel
    : {}) as Record<string, unknown>;
  const rawWelcome = (raw.welcome && typeof raw.welcome === "object" ? raw.welcome : {}) as Record<
    string,
    unknown
  >;
  const rawChangelog = (raw.changelog && typeof raw.changelog === "object"
    ? raw.changelog
    : {}) as Record<string, unknown>;

  const usedIds = new Set<string>();
  const categories = (Array.isArray(rawTickets.categories) ? rawTickets.categories : fallback.tickets.categories)
    .slice(0, MAX_CATEGORIES)
    .map((entry, index) => normalizeCategory(entry, index, usedIds));

  const usedTagIds = new Set<string>();
  const tags = (Array.isArray(rawTickets.tags) ? rawTickets.tags : fallback.tickets.tags)
    .slice(0, MAX_TAGS)
    .map((entry, index) => normalizeTag(entry, index, usedTagIds));

  const usedSnippetIds = new Set<string>();
  const snippets = (
    Array.isArray(rawTickets.snippets) ? rawTickets.snippets : fallback.tickets.snippets
  )
    .slice(0, MAX_SNIPPETS)
    .map((entry, index) => normalizeSnippet(entry, index, usedSnippetIds));

  const blocks = normalizeBlocks(rawPanel.blocks, fallback.panel.blocks);
  if (blocks.length === 0) {
    blocks.push({ type: "text", content: "## Support" }, {
      type: "select",
      placeholder: "Choose a ticket category…",
      categories: [],
    });
  }
  if (!blocks.some((block) => block.type === "text")) {
    blocks.unshift({ type: "text", content: "## Support" });
  }

  const customBlocks = normalizeBlocks(rawCustom.blocks, fallback.customPanel.blocks);
  if (customBlocks.length === 0) {
    customBlocks.push({ type: "text", content: "## New container" });
  }

  const welcomeBlocks = normalizeBlocks(rawWelcome.blocks, fallback.welcome.blocks).filter(
    (block) => block.type !== "select",
  );
  if (welcomeBlocks.length === 0) {
    welcomeBlocks.push({ type: "text", content: "## Welcome to {server}, {user}!" });
  }

  const config: BotConfig = {
    appName: text(raw.appName, fallback.appName).trim().slice(0, 60) || fallback.appName,
    guildId: /^\d{5,25}$/.test(text(raw.guildId).trim()) ? text(raw.guildId).trim() : "",
    roles: {
      adminRoleIds: idList(rawRoles.adminRoleIds, fallback.roles.adminRoleIds),
      ceoRoleIds: idList(rawRoles.ceoRoleIds, fallback.roles.ceoRoleIds),
      moderatorRoleIds: idList(rawRoles.moderatorRoleIds, fallback.roles.moderatorRoleIds),
      ticketAccessRoleIds: idList(rawRoles.ticketAccessRoleIds, fallback.roles.ticketAccessRoleIds),
      premiumRoleIds: idList(rawRoles.premiumRoleIds, fallback.roles.premiumRoleIds),
    },
    tickets: {
      panelChannelId: /^\d{5,25}$/.test(text(rawTickets.panelChannelId).trim())
        ? text(rawTickets.panelChannelId).trim()
        : "",
      transcriptChannelId: /^\d{5,25}$/.test(text(rawTickets.transcriptChannelId).trim())
        ? text(rawTickets.transcriptChannelId).trim()
        : "",
      notifyChannelId: /^\d{5,25}$/.test(text(rawTickets.notifyChannelId).trim())
        ? text(rawTickets.notifyChannelId).trim()
        : "",
      threadChannelId: /^\d{5,25}$/.test(text(rawTickets.threadChannelId).trim())
        ? text(rawTickets.threadChannelId).trim()
        : "",
      nameTemplate: text(rawTickets.nameTemplate, fallback.tickets.nameTemplate).trim().slice(0, 80) || "ticket-{number}",
      maxOpenPerUser: clampInt(rawTickets.maxOpenPerUser, fallback.tickets.maxOpenPerUser, 1, 25),
      allowUserClose: rawTickets.allowUserClose !== false,
      categories,
      tags,
      snippets,
    },
    panel: {
      accentColor: color(rawPanel.accentColor, fallback.panel.accentColor),
      messageId: /^\d{5,25}$/.test(text(rawPanel.messageId).trim())
        ? text(rawPanel.messageId).trim()
        : "",
      blocks,
    },
    customPanel: {
      accentColor: color(rawCustom.accentColor, fallback.customPanel.accentColor),
      messageId: "",
      blocks: customBlocks,
    },
    welcome: {
      enabled: rawWelcome.enabled === true,
      channelId: /^\d{5,25}$/.test(text(rawWelcome.channelId).trim())
        ? text(rawWelcome.channelId).trim()
        : "",
      accentColor: color(rawWelcome.accentColor, fallback.welcome.accentColor),
      blocks: welcomeBlocks,
    },
    changelog: {
      channelId: channelId(rawChangelog.channelId),
      premiumChannelId: channelId(rawChangelog.premiumChannelId),
      pingRoleIds: idList(rawChangelog.pingRoleIds, fallback.changelog.pingRoleIds),
      premiumPingRoleIds: idList(
        rawChangelog.premiumPingRoleIds,
        fallback.changelog.premiumPingRoleIds,
      ),
    },
  };

  // The select menu must only reference real categories (an empty list means
  // "show every category").
  const ids = new Set(categories.map((category) => category.id));
  for (const block of [
    ...config.panel.blocks,
    ...config.customPanel.blocks,
    ...config.welcome.blocks,
  ]) {
    if (block.type === "select") {
      block.categories = block.categories.filter((id) => ids.has(id));
    } else if (block.type === "button" && block.categoryId && !ids.has(block.categoryId)) {
      block.categoryId = "";
    }
  }

  return config;
}

async function readConfigFile(): Promise<BotConfig> {
  try {
    const raw = await fs.readFile(configPath(), "utf8");
    return normalizeConfig(JSON.parse(raw));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return clone(DEFAULT_CONFIG);
    }
    console.error("[config] Could not read the config seed file:", error);
    return clone(DEFAULT_CONFIG);
  }
}

export async function readConfig(): Promise<BotConfig> {
  if (mongoEnabled()) {
    try {
      const db = await getMongoDb();
      const collection = db.collection<{ _id: string; value?: unknown; updatedAt?: Date }>(
        CONFIG_COLLECTION,
      );
      const document = (await collection.findOne({ _id: CONFIG_DOC_ID })) as
        | { value?: unknown }
        | null;
      if (document) {
        return normalizeConfig(document.value);
      }
      // First run: import the values from config.json once, then MongoDB is
      // the single source of truth and the file is no longer used.
      const seed = await readConfigFile();
      await collection.replaceOne(
        { _id: CONFIG_DOC_ID },
        { value: seed, updatedAt: new Date() },
        { upsert: true },
      );
      return seed;
    } catch (error) {
      console.error("[config] Could not read the MongoDB configuration:", error);
      return readConfigFile();
    }
  }
  return readConfigFile();
}

/** Persists the configuration. MongoDB is used whenever MONGODB_URI is set. */
export async function writeConfig(input: unknown): Promise<BotConfig> {
  const config = normalizeConfig(input);
  if (mongoEnabled()) {
    const db = await getMongoDb();
    await db
      .collection<{ _id: string; value?: unknown; updatedAt?: Date }>(CONFIG_COLLECTION)
      .replaceOne(
        { _id: CONFIG_DOC_ID },
        { value: config, updatedAt: new Date() },
        { upsert: true },
      );
    return config;
  }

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

export function configStoreLabel(): string {
  return mongoEnabled() ? "MongoDB" : "config.json";
}

export function isValidDiscordId(value: string): boolean {
  return /^\d{5,25}$/.test(value.trim());
}
