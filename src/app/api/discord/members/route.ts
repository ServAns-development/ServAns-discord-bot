import { NextResponse } from "next/server";
import { readConfig } from "@shared/config";
import { guildMemberSearch } from "@/lib/guild-lookup";
import { apiUser, jsonError } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (!query) {
    return NextResponse.json({ members: [] });
  }
  const config = await readConfig();
  if (!config.guildId) {
    return NextResponse.json({ members: [] });
  }
  try {
    const members = await guildMemberSearch(config, query);
    return NextResponse.json({ members });
  } catch (error) {
    console.error("[api] Could not search Discord members:", error);
    return jsonError(
      "Could not search members. Enable Server Members Intent for the bot in the Discord developer portal.",
      502,
    );
  }
}
