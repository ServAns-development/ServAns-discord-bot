import type { BotConfig, ChangelogTarget } from "./types";
import { COMPONENT, hexToInt } from "./panel";

/** Kinds of change shown in the changelog composer and container. */
export const CHANGELOG_KINDS = [
  { id: "added", label: "Added", emoji: "✨" },
  { id: "updated", label: "Updated", emoji: "🔧" },
  { id: "improved", label: "Improved", emoji: "🚀" },
  { id: "fixed", label: "Fixed", emoji: "🐛" },
  { id: "removed", label: "Removed", emoji: "🗑️" },
] as const;

export type ChangelogKind = (typeof CHANGELOG_KINDS)[number]["id"];

export type ChangelogEntry = {
  kind: ChangelogKind;
  text: string;
};

export type ChangelogPayload = {
  target: ChangelogTarget;
  /** Date in `YYYY-MM-DD` form. */
  date: string;
  entries: ChangelogEntry[];
};

export const MAX_CHANGELOG_ENTRIES = 40;
const MAX_ENTRY_LENGTH = 500;

export function isChangelogKind(value: unknown): value is ChangelogKind {
  return CHANGELOG_KINDS.some((kind) => kind.id === value);
}

/** Formats `YYYY-MM-DD` as `3 December 2026`, falling back to the raw value. */
export function formatChangelogDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return value;
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function changelogChannelId(config: BotConfig, target: ChangelogTarget): string {
  return target === "premium" ? config.changelog.premiumChannelId : config.changelog.channelId;
}

export function changelogPingRoleIds(config: BotConfig, target: ChangelogTarget): string[] {
  return target === "premium"
    ? config.changelog.premiumPingRoleIds
    : config.changelog.pingRoleIds;
}

/**
 * Builds the Components V2 container for a changelog post. Entries are grouped
 * by kind (Added, Updated, …) and the date is shown in the heading.
 */
export function renderChangelogComponents(
  config: BotConfig,
  payload: ChangelogPayload,
): Record<string, unknown>[] {
  const label = payload.target === "premium" ? "Premium changelogs" : "Changelogs";
  const dateLabel = formatChangelogDate(payload.date);
  const roleIds = changelogPingRoleIds(config, payload.target);

  const groups = new Map<ChangelogKind, string[]>();
  for (const entry of payload.entries.slice(0, MAX_CHANGELOG_ENTRIES)) {
    const content = entry.text.trim().slice(0, MAX_ENTRY_LENGTH);
    if (!content || !isChangelogKind(entry.kind)) {
      continue;
    }
    const items = groups.get(entry.kind) ?? [];
    items.push(content);
    groups.set(entry.kind, items);
  }

  const inner: Record<string, unknown>[] = [
    {
      type: COMPONENT.TEXT_DISPLAY,
      content: `## ${label} — ${dateLabel}`.slice(0, 4000),
    },
  ];

  if (roleIds.length > 0) {
    inner.push({
      type: COMPONENT.TEXT_DISPLAY,
      content: roleIds.map((id) => `<@&${id}>`).join(" ").slice(0, 4000),
    });
  }

  for (const kind of CHANGELOG_KINDS) {
    const items = groups.get(kind.id);
    if (!items || items.length === 0) {
      continue;
    }
    inner.push({ type: COMPONENT.SEPARATOR, divider: true, spacing: 1 });
    inner.push({
      type: COMPONENT.TEXT_DISPLAY,
      content: `### ${kind.emoji} ${kind.label}\n${items
        .map((item) => `- ${item}`)
        .join("\n")}`.slice(0, 4000),
    });
  }

  return [
    {
      type: COMPONENT.CONTAINER,
      accent_color: hexToInt(config.panel.accentColor),
      components: inner,
    },
  ];
}
