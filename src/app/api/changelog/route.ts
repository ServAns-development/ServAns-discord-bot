import { NextResponse } from "next/server";
import {
  MAX_CHANGELOG_ENTRIES,
  changelogChannelId,
  changelogPingRoleIds,
  isChangelogKind,
  renderChangelogComponents,
  type ChangelogEntry,
} from "@shared/changelog";
import { readConfig } from "@shared/config";
import { recordAudit } from "@shared/audit";
import { DiscordApiError, sendChannelMessage } from "@shared/discord";
import { MESSAGE_FLAG_COMPONENTS_V2 } from "@shared/panel";
import type { ChangelogTarget } from "@shared/types";
import { apiUser, jsonError, readJson } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function POST(request: Request) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  if (!user.access.canEdit) {
    return jsonError("Administrator access required", 403);
  }

  const body = await readJson(request);
  const target: ChangelogTarget = body?.target === "premium" ? "premium" : "standard";
  const date =
    typeof body?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : today();

  const rawEntries = Array.isArray(body?.entries) ? body.entries : [];
  const entries: ChangelogEntry[] = rawEntries
    .map((entry): ChangelogEntry | null => {
      const row = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
      const text = typeof row.text === "string" ? row.text.trim() : "";
      if (!text || !isChangelogKind(row.kind)) {
        return null;
      }
      return { kind: row.kind, text: text.slice(0, 500) };
    })
    .filter((entry): entry is ChangelogEntry => entry !== null)
    .slice(0, MAX_CHANGELOG_ENTRIES);

  if (entries.length === 0) {
    return jsonError("Add at least one changelog entry before sending.");
  }

  const config = await readConfig();
  const channelId = changelogChannelId(config, target);
  if (!channelId) {
    return jsonError(
      `Choose the ${target === "premium" ? "premium " : ""}changelog channel in the settings above before sending.`,
    );
  }

  try {
    const message = await sendChannelMessage(channelId, {
      flags: MESSAGE_FLAG_COMPONENTS_V2,
      components: renderChangelogComponents(config, { target, date, entries }),
      allowed_mentions: {
        parse: [],
        roles: changelogPingRoleIds(config, target),
      },
    });
    await recordAudit({
      actor: { id: user.id, name: user.displayName },
      action: "changelog.send",
      summary: `${user.displayName} sent a ${target} changelog for ${date}.`,
      targetType: "changelog",
      targetId: channelId,
      targetLabel: `${target === "premium" ? "Premium" : "Standard"} changelog · ${date}`,
      metadata: { entries: entries.length, messageId: message.id },
    });
    return NextResponse.json({
      ok: true,
      messageId: message.id,
      channelId,
      target,
    });
  } catch (error) {
    if (error instanceof DiscordApiError) {
      const hint =
        error.status === 403
          ? "The bot needs View Channel and Send Messages in that channel."
          : error.status === 404
            ? "That channel does not exist, or the bot is not in the server."
            : "Discord rejected the changelog container.";
      return jsonError(`${hint} (${error.status})`, 400);
    }
    console.error("[api] Could not send the changelog:", error);
    return jsonError("Could not send the changelog. Check the bot token and channel IDs.", 500);
  }
}
