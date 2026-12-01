import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { readConfig } from "@shared/config";
import { oauthRedirectUri, stateCookieOptions } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  const config = await readConfig();

  if (!clientId || !clientSecret || !config.guildId) {
    return NextResponse.redirect(new URL("/login?error=setup", origin));
  }

  const state = randomBytes(24).toString("base64url");
  const authorize = new URL("https://discord.com/oauth2/authorize");
  authorize.searchParams.set("client_id", clientId);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("redirect_uri", oauthRedirectUri(origin));
  authorize.searchParams.set("scope", "identify");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("prompt", "consent");

  const response = NextResponse.redirect(authorize);
  response.cookies.set({ ...stateCookieOptions(), value: state });
  return response;
}
