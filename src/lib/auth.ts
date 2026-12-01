import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "servans_ticket_session";
export const OAUTH_STATE_COOKIE = "servans_ticket_oauth";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export type SessionPayload = {
  id: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  roles: string[];
  exp: number;
};

function secret(): string {
  const value = process.env.SESSION_SECRET?.trim();
  if (value) {
    return value;
  }
  if (process.env.NODE_ENV === "production") {
    console.warn("[auth] SESSION_SECRET is missing. Set it in .env before deploying.");
  }
  return "servans-tickets-local-development-secret-change-me";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken(
  user: Omit<SessionPayload, "exp">,
  ttlSeconds = SESSION_TTL_SECONDS,
): string {
  const payload = Buffer.from(
    JSON.stringify({
      ...user,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    } satisfies SessionPayload),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) {
    return null;
  }
  const [payload, signature] = token.split(".");
  if (!payload || !signature) {
    return null;
  }
  const expected = sign(payload);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<SessionPayload>;
    if (
      typeof parsed.id !== "string" ||
      typeof parsed.username !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return {
      id: parsed.id,
      username: parsed.username,
      globalName: typeof parsed.globalName === "string" ? parsed.globalName : null,
      avatar: typeof parsed.avatar === "string" ? parsed.avatar : null,
      roles: Array.isArray(parsed.roles)
        ? parsed.roles.filter((role): role is string => typeof role === "string")
        : [],
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function appUrl(origin?: string): string {
  return (process.env.APP_URL?.trim() || origin || "http://localhost:3000").replace(/\/+$/, "");
}

export function oauthRedirectUri(origin?: string): string {
  return process.env.DISCORD_REDIRECT_URI?.trim() || `${appUrl(origin)}/api/auth/discord/callback`;
}

export function cookieSecure(): boolean {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    return configured.startsWith("https://");
  }
  return process.env.NODE_ENV === "production";
}

export function sessionCookieOptions() {
  return {
    name: SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: cookieSecure(),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function stateCookieOptions() {
  return {
    name: OAUTH_STATE_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: cookieSecure(),
    path: "/",
    maxAge: 10 * 60,
  };
}
