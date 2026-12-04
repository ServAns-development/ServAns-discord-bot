import { NextResponse } from "next/server";
import { readConfig, writeConfig } from "@shared/config";
import { recordAudit } from "@shared/audit";
import { DiscordApiError } from "@shared/discord";
import { publishPanel, TicketError } from "@shared/tickets";
import { apiUser, jsonError, readJson } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  if (!user.access.canEdit) {
    return jsonError("Administrator access required", 403);
  }
  const body = await readJson(request);
  try {
    const config = body && "config" in body ? await writeConfig(body.config) : await readConfig();
    const result = await publishPanel(config);
    const saved = await writeConfig({
      ...config,
      panel: { ...config.panel, messageId: result.messageId },
    });
    await recordAudit({
      actor: { id: user.id, name: user.displayName },
      action: "panel.publish",
      summary: `${user.displayName} ${result.edited ? "updated" : "published"} the ticket panel.`,
      targetType: "panel",
      targetId: result.channelId,
      targetLabel: `Panel · channel ${result.channelId}`,
      metadata: { messageId: result.messageId, edited: result.edited },
    });
    return NextResponse.json({ ok: true, ...result, config: saved });
  } catch (error) {
    if (error instanceof TicketError) {
      return jsonError(error.message, 400);
    }
    if (error instanceof DiscordApiError) {
      const hint =
        error.status === 403
          ? "The bot needs View Channel, Send Messages and Embed Links in the panel channel."
          : error.status === 404
            ? "The panel channel does not exist, or the bot is not in the server."
            : "Discord rejected the panel.";
      return jsonError(`${hint} (${error.status})`, 400);
    }
    console.error("[api] Panel publish failed:", error);
    return jsonError("Could not publish the panel. Check the bot token and channel IDs.", 500);
  }
}
