import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { accessForRoles, type Access } from "@shared/access";
import { readConfig } from "@shared/config";
import { avatarUrl, getGuildMember, hasBotToken } from "@shared/discord";
import type { BotConfig } from "@shared/types";
import { SESSION_COOKIE, verifySessionToken } from "./auth";

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  roles: string[];
  access: Access;
};

type MemberCache = {
  roles: string[];
  at: number;
};

const globalCache = globalThis as typeof globalThis & {
  __servansRoleCache?: Map<string, MemberCache>;
};

function cache(): Map<string, MemberCache> {
  if (!globalCache.__servansRoleCache) {
    globalCache.__servansRoleCache = new Map();
  }
  return globalCache.__servansRoleCache;
}

const ROLE_TTL_MS = 30_000;

/**
 * Roles are verified against Discord on every request (cached for 30 seconds).
 * If Discord is temporarily unreachable we fall back to the roles signed into
 * the session cookie, so a short outage does not lock the team out.
 */
async function liveRoles(
  userId: string,
  config: BotConfig,
  fallback: string[],
): Promise<string[]> {
  if (!config.guildId || !hasBotToken()) {
    return fallback;
  }
  const key = `${config.guildId}:${userId}`;
  const hit = cache().get(key);
  if (hit && Date.now() - hit.at < ROLE_TTL_MS) {
    return hit.roles;
  }
  try {
    const member = await getGuildMember(config.guildId, userId);
    if (!member) {
      cache().set(key, { roles: [], at: Date.now() });
      return [];
    }
    cache().set(key, { roles: member.roles, at: Date.now() });
    return member.roles;
  } catch (error) {
    console.error("[session] Could not refresh Discord roles, using the session snapshot:", error);
    return fallback;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const payload = verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!payload) {
    return null;
  }
  const config = await readConfig();
  const roles = await liveRoles(payload.id, config, payload.roles);
  return {
    id: payload.id,
    username: payload.username,
    displayName: payload.globalName || payload.username,
    avatarUrl: avatarUrl(payload.id, payload.avatar),
    roles,
    access: accessForRoles(roles, config),
  };
}

export async function requireSession(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

/** Admin or CEO only: the container editor and statistics. */
export async function requireEditor(): Promise<SessionUser> {
  const user = await requireSession();
  if (!user.access.canEdit) {
    redirect("/tickets");
  }
  return user;
}

export async function requireStats(): Promise<SessionUser> {
  const user = await requireSession();
  if (!user.access.canViewStats) {
    redirect("/tickets");
  }
  return user;
}

/**
 * Any signed-in server member can open the ticket area: staff see every
 * ticket, regular members only see their own conversations.
 */
export async function requireTickets(): Promise<SessionUser> {
  return requireSession();
}

/** Staff-only pages (statistics, transcripts for every ticket). */
export async function requireTicketStaff(): Promise<SessionUser> {
  const user = await requireSession();
  if (!user.access.canUseTickets) {
    redirect("/tickets");
  }
  return user;
}

export function discordConfigured(): {
  ok: boolean;
  missing: string[];
} {
  const missing: string[] = [];
  if (!process.env.DISCORD_CLIENT_ID?.trim()) missing.push("DISCORD_CLIENT_ID");
  if (!process.env.DISCORD_CLIENT_SECRET?.trim()) missing.push("DISCORD_CLIENT_SECRET");
  if (!process.env.DISCORD_TOKEN?.trim() && !process.env.DISCORD_BOT_TOKEN?.trim()) {
    missing.push("DISCORD_TOKEN");
  }
  return { ok: missing.length === 0, missing };
}
