import { NextResponse } from "next/server";
import { readConfig, writeConfig } from "@shared/config";
import { recordAudit } from "@shared/audit";
import { apiUser, jsonError, readJson } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  if (!user.access.canEdit) {
    return jsonError("Administrator access required", 403);
  }
  return NextResponse.json({ config: await readConfig() });
}

export async function PATCH(request: Request) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  if (!user.access.canEdit) {
    return jsonError("Administrator access required", 403);
  }
  const body = await readJson(request);
  if (!body || !("config" in body)) {
    return jsonError("Nothing to save");
  }
  try {
    const config = await writeConfig(body.config);
    await recordAudit({
      actor: { id: user.id, name: user.displayName },
      action: "config.save",
      summary: `${user.displayName} saved the bot configuration.`,
      targetType: "config",
      targetLabel: "Configuration",
    });
    return NextResponse.json({ ok: true, config });
  } catch (error) {
    console.error("[api] Could not save the configuration:", error);
    return jsonError(
      "Could not save the configuration. Check that MONGODB_URI is valid and the database is reachable.",
      500,
    );
  }
}
