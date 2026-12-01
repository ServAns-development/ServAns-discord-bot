import { NextResponse } from "next/server";
import { readConfig, writeConfig } from "@shared/config";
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
    return NextResponse.json({ ok: true, config });
  } catch (error) {
    console.error("[api] Could not save config.json:", error);
    return jsonError(
      "Could not write config.json. Check that the file and its folder are writable by the dashboard.",
      500,
    );
  }
}
