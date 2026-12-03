import { NextResponse } from "next/server";
import { readConfig } from "@shared/config";
import { guildChannels } from "@/lib/guild-lookup";
import { apiUser, jsonError } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  const query = new URL(request.url).searchParams.get("q")?.trim().toLowerCase() ?? "";
  const config = await readConfig();
  if (!config.guildId) {
    return NextResponse.json({ channels: [] });
  }
  try {
    const channels = await guildChannels(config);
    const matches = channels
      .filter((channel) => !query || channel.name.toLowerCase().includes(query))
      .slice(0, 25)
      .map((channel) => ({ id: channel.id, name: channel.name, type: channel.type }));
    return NextResponse.json({ channels: matches });
  } catch (error) {
    console.error("[api] Could not load Discord channels:", error);
    return jsonError("Could not load channels from Discord.", 502);
  }
}
