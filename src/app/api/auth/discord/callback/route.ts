import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readConfig } from "@shared/config";
import { getGuildMember } from "@shared/discord";
import {
  createSessionToken,
  oauthRedirectUri,
  OAUTH_STATE_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type DiscordProfile = {
  id?: unknown;
  username?: unknown;
  global_name?: unknown;
  avatar?: unknown;
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;

  function fail(code: string): NextResponse {
    const response = NextResponse.redirect(new URL(`/login?error=${code}`, origin));
    response.cookies.set({ ...sessionCookieOptions(), value: "", maxAge: 0 });
    response.cookies.set({ ...sessionCookieOptions(), name: OAUTH_STATE_COOKIE, value: "", maxAge: 0 });
    return response;
  }

  if (url.searchParams.get("error")) {
    return fail("cancelled");
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const store = await cookies();
  const expectedState = store.get(OAUTH_STATE_COOKIE)?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return fail("state");
  }

  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  const config = await readConfig();
  if (!clientId || !clientSecret || !config.guildId) {
    return fail("setup");
  }

  try {
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: oauthRedirectUri(origin),
      }),
      cache: "no-store",
    });
    if (!tokenResponse.ok) {
      console.error("Discord token exchange failed", tokenResponse.status, await tokenResponse.text().catch(() => ""));
      return fail("failed");
    }
    const token = (await tokenResponse.json()) as { access_token?: unknown };
    if (typeof token.access_token !== "string") {
      return fail("failed");
    }

    const profileResponse = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${token.access_token}` },
      cache: "no-store",
    });
    if (!profileResponse.ok) {
      return fail("failed");
    }
    const profile = (await profileResponse.json()) as DiscordProfile;
    if (typeof profile.id !== "string" || typeof profile.username !== "string") {
      return fail("failed");
    }

    const member = await getGuildMember(config.guildId, profile.id);
    if (!member) {
      return fail("not_member");
    }

    const session = createSessionToken({
      id: profile.id,
      username: profile.username,
      globalName:
        typeof profile.global_name === "string" && profile.global_name ? profile.global_name : null,
      avatar: typeof profile.avatar === "string" && profile.avatar ? profile.avatar : null,
      roles: member.roles,
    });

    const response = NextResponse.redirect(new URL("/", origin));
    response.cookies.set({ ...sessionCookieOptions(), value: session });
    response.cookies.set({ ...sessionCookieOptions(), name: OAUTH_STATE_COOKIE, value: "", maxAge: 0 });
    return response;
  } catch (error) {
    console.error("Discord OAuth callback failed", error);
    return fail("failed");
  }
}
