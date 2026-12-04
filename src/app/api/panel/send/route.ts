import { NextResponse } from "next/server";
import { normalizeConfig, readConfig } from "@shared/config";
import { recordAudit } from "@shared/audit";
import { DiscordApiError, sendChannelMessage } from "@shared/discord";
import { MESSAGE_FLAG_COMPONENTS_V2, renderPanelComponents } from "@shared/panel";
import { apiUser, jsonError, readJson } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Sends the container currently being edited to an arbitrary text channel as a
 * one-off copy. Unlike /api/panel/publish this does not remember the message or
 * touch the saved panel configuration.
 */
export async function POST(request: Request) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  if (!user.access.canEdit) {
    return jsonError("Administrator access required", 403);
  }

  const body = await readJson(request);
  const channelId = typeof body?.channelId === "string" ? body.channelId.trim() : "";
  if (!/^\d{5,25}$/.test(channelId)) {
    return jsonError("Choose a channel to send the container to.");
  }

  try {
    const config = normalizeConfig(body && "config" in body ? body.config : await readConfig());
    const message = await sendChannelMessage(channelId, {
      flags: MESSAGE_FLAG_COMPONENTS_V2,
      components: renderPanelComponents(config),
      allowed_mentions: { parse: [] },
    });
    await recordAudit({
      actor: { id: user.id, name: user.displayName },
      action: "panel.send",
      summary: `${user.displayName} sent a container to channel ${channelId}.`,
      targetType: "panel",
      targetId: channelId,
      targetLabel: `Container · channel ${channelId}`,
      metadata: { messageId: message.id },
    });
    return NextResponse.json({ ok: true, messageId: message.id, channelId });
  } catch (error) {
    if (error instanceof DiscordApiError) {
      const hint =
        error.status === 403
          ? "The bot needs View Channel and Send Messages in that channel."
          : error.status === 404
            ? "That channel does not exist, or the bot is not in the server."
            : "Discord rejected the container.";
      return jsonError(`${hint} (${error.status})`, 400);
    }
    console.error("[api] Could not send the container:", error);
    return jsonError("Could not send the container. Check the bot token and channel IDs.", 500);
  }
}
