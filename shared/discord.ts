/**
 * Minimal Discord REST client shared by the bot process and the dashboard.
 * Using the REST API directly keeps dashboard actions working even when the
 * gateway connection lives in another container.
 */

import { MESSAGE_FLAG_COMPONENTS_V2 } from "./panel";

const API_BASE = "https://discord.com/api/v10";

export class DiscordApiError extends Error {
  status: number;
  body: string;

  constructor(status: number, body: string, path: string) {
    super(`Discord API ${status} for ${path}: ${body.slice(0, 300)}`);
    this.name = "DiscordApiError";
    this.status = status;
    this.body = body;
  }
}

export function botToken(): string {
  return (process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN || "").trim();
}

export function hasBotToken(): boolean {
  return botToken().length > 0;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  reason?: string;
  timeoutMs?: number;
};

async function rawRequest(path: string, options: RequestOptions): Promise<Response> {
  const token = botToken();
  if (!token) {
    throw new Error("DISCORD_TOKEN is not set. Add the bot token to your .env file.");
  }
  const headers: Record<string, string> = {
    Authorization: `Bot ${token}`,
    "User-Agent": "ServAnsTickets (https://github.com/ServAns-development, 1.0.0)",
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.reason) {
    headers["X-Audit-Log-Reason"] = encodeURIComponent(options.reason.slice(0, 400));
  }
  return fetch(`${API_BASE}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store",
    signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
  });
}

export async function discordRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await rawRequest(path, options);
  if (response.status === 429) {
    const retry = (await response.json().catch(() => null)) as { retry_after?: number } | null;
    const wait = Math.min(5, Math.max(0.25, Number(retry?.retry_after) || 1));
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    response = await rawRequest(path, options);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new DiscordApiError(response.status, body, path);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export type DiscordRole = {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
};

export type DiscordChannel = {
  id: string;
  name: string;
  type: number;
  parent_id: string | null;
  position: number;
};

export type DiscordMember = {
  roles: string[];
  nick: string | null;
  user: {
    id: string;
    username: string;
    global_name: string | null;
    avatar: string | null;
  };
};

export type DiscordMessage = {
  id: string;
  content: string;
  timestamp: string;
  author: {
    id: string;
    username: string;
    global_name?: string | null;
    avatar: string | null;
    bot?: boolean;
  };
  attachments: { url: string; filename: string; content_type?: string | null }[];
};

export async function getGuildMember(guildId: string, userId: string): Promise<DiscordMember | null> {
  try {
    return await discordRequest<DiscordMember>(`/guilds/${guildId}/members/${userId}`);
  } catch (error) {
    if (error instanceof DiscordApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function getGuild(
  guildId: string,
): Promise<{ id: string; name: string; icon: string | null } | null> {
  try {
    return await discordRequest(`/guilds/${guildId}`);
  } catch (error) {
    if (error instanceof DiscordApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function getGuildChannels(guildId: string): Promise<DiscordChannel[]> {
  return discordRequest<DiscordChannel[]>(`/guilds/${guildId}/channels`);
}

export async function getGuildRoles(guildId: string): Promise<DiscordRole[]> {
  const roles = await discordRequest<DiscordRole[]>(`/guilds/${guildId}/roles`);
  return roles.sort((a, b) => b.position - a.position);
}

export async function sendChannelMessage(
  channelId: string,
  payload: Record<string, unknown>,
): Promise<{ id: string; channel_id: string }> {
  return discordRequest(`/channels/${channelId}/messages`, { method: "POST", body: payload });
}

/** Opens (or reuses) the bot's direct-message channel with a user. */
export async function createDirectMessageChannel(userId: string): Promise<string> {
  const channel = await discordRequest<{ id: string }>("/users/@me/channels", {
    method: "POST",
    body: { recipient_id: userId },
    timeoutMs: 15_000,
  });
  return channel.id;
}

/**
 * Sends a message to a user's DMs. Throws if the user has DMs disabled or has
 * blocked the bot, so callers should treat failures as non-fatal.
 */
export async function sendDirectMessage(
  userId: string,
  payload: Record<string, unknown>,
): Promise<{ id: string; channel_id: string }> {
  const channelId = await createDirectMessageChannel(userId);
  return sendChannelMessage(channelId, payload);
}

export async function editChannelMessage(
  channelId: string,
  messageId: string,
  payload: Record<string, unknown>,
): Promise<unknown> {
  return discordRequest(`/channels/${channelId}/messages/${messageId}`, {
    method: "PATCH",
    body: payload,
  });
}

export async function createGuildChannel(
  guildId: string,
  payload: Record<string, unknown>,
): Promise<{ id: string }> {
  return discordRequest(`/guilds/${guildId}/channels`, {
    method: "POST",
    body: payload,
    reason: "ServAns ticket opened",
  });
}

export type ThreadChannel = {
  id: string;
  name: string;
  parent_id?: string | null;
  type: number;
};

/** Creates a thread in a text or forum channel. */
export async function createThread(
  parentChannelId: string,
  payload: Record<string, unknown>,
): Promise<ThreadChannel> {
  return discordRequest<ThreadChannel>(`/channels/${parentChannelId}/threads`, {
    method: "POST",
    body: payload,
    reason: "ServAns ticket opened",
  });
}

/**
 * Lists guild members (paginated). Requires the Server Members privileged
 * intent. Used to add ticket staff to private threads, which are otherwise
 * only visible to their members.
 */
export async function listGuildMembers(
  guildId: string,
  max = 1000,
): Promise<DiscordMember[]> {
  const members: DiscordMember[] = [];
  let after = "";
  while (members.length < max) {
    const query = new URLSearchParams({ limit: "1000" });
    if (after) {
      query.set("after", after);
    }
    const batch = await discordRequest<DiscordMember[]>(
      `/guilds/${guildId}/members?${query.toString()}`,
    );
    if (batch.length === 0) {
      break;
    }
    members.push(...batch);
    after = batch[batch.length - 1]?.user.id ?? "";
    if (batch.length < 1000 || !after) {
      break;
    }
  }
  return members;
}

/**
 * Searches guild members by name/nickname. Used by the ticket composer to
 * autocomplete @mentions. Requires the Server Members intent.
 */
export async function searchGuildMembers(
  guildId: string,
  query: string,
  limit = 10,
): Promise<DiscordMember[]> {
  const params = new URLSearchParams({
    query,
    limit: String(Math.min(25, Math.max(1, limit))),
  });
  return discordRequest<DiscordMember[]>(`/guilds/${guildId}/members/search?${params.toString()}`);
}

/** Adds a user to a private thread so they can see and reply to it. */
export async function addThreadMember(threadId: string, userId: string): Promise<void> {
  await discordRequest(`/channels/${threadId}/thread-members/${userId}`, { method: "PUT" });
}

/** Removes a user from a thread. */
export async function removeThreadMember(threadId: string, userId: string): Promise<void> {
  await discordRequest(`/channels/${threadId}/thread-members/${userId}`, { method: "DELETE" });
}

export async function deleteChannel(channelId: string, reason?: string): Promise<void> {
  await discordRequest(`/channels/${channelId}`, {
    method: "DELETE",
    reason: reason ?? "ServAns ticket closed",
  });
}

export async function getChannelMessages(
  channelId: string,
  limit = 1000,
): Promise<DiscordMessage[]> {
  const collected: DiscordMessage[] = [];
  let before: string | undefined;
  while (collected.length < limit) {
    const batchSize = Math.min(100, limit - collected.length);
    const query = new URLSearchParams({ limit: String(batchSize) });
    if (before) {
      query.set("before", before);
    }
    const batch = await discordRequest<DiscordMessage[]>(
      `/channels/${channelId}/messages?${query.toString()}`,
    );
    if (batch.length === 0) {
      break;
    }
    collected.push(...batch);
    before = batch[batch.length - 1]?.id;
    if (batch.length < batchSize) {
      break;
    }
  }
  return collected;
}

/** Uploads a transcript to the configured transcript channel. */
export async function sendTranscriptFile(
  channelId: string,
  filename: string,
  html: string,
  content: string,
  components?: Record<string, unknown>[],
): Promise<void> {
  const token = botToken();
  if (!token) {
    throw new Error("DISCORD_TOKEN is not set");
  }
  const form = new FormData();
  // Components V2 messages cannot include `content`; the summary lives in the
  // container instead. The attachment has to be declared so the File component
  // can reference it with `attachment://<filename>`.
  const payload: Record<string, unknown> =
    components && components.length > 0
      ? {
          flags: MESSAGE_FLAG_COMPONENTS_V2,
          components,
          attachments: [{ id: 0, filename, description: "Ticket transcript" }],
          allowed_mentions: { parse: [] },
        }
      : {
          content,
          attachments: [{ id: 0, filename, description: "Ticket transcript" }],
          allowed_mentions: { parse: [] },
        };
  form.append("payload_json", JSON.stringify(payload));
  form.append("files[0]", new Blob([html], { type: "text/html" }), filename);
  const response = await fetch(`${API_BASE}/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bot ${token}`,
      "User-Agent": "ServAnsTickets (https://github.com/ServAns-development, 1.0.0)",
    },
    body: form,
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new DiscordApiError(response.status, body, `/channels/${channelId}/messages (upload)`);
  }
}

export function avatarUrl(userId: string, avatar: string | null, size = 128): string {
  if (!avatar) {
    let index = 0;
    try {
      index = Number((BigInt(userId) >> 22n) % 6n);
    } catch {
      index = 0;
    }
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
  }
  return `https://cdn.discordapp.com/avatars/${userId}/${avatar}.png?size=${size}`;
}

export const PERMISSIONS = {
  VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n,
  EMBED_LINKS: 1n << 14n,
  ATTACH_FILES: 1n << 15n,
  READ_MESSAGE_HISTORY: 1n << 16n,
} as const;

export function permissionBits(...bits: bigint[]): string {
  return bits.reduce((total, bit) => total | bit, 0n).toString();
}
