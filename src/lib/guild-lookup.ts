import {
  getGuildChannels,
  getGuildMember,
  searchGuildMembers,
  type DiscordMember,
} from "@shared/discord";
import { staffRank } from "@shared/access";
import type { BotConfig } from "@shared/types";

export type LookupChannel = {
  id: string;
  name: string;
  type: number;
  parentId: string | null;
};

export type LookupMember = {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  /** Staff rank (0 = not ticket staff). Used to filter escalation targets. */
  rank: number;
};

// Channels change rarely, so a short in-process cache keeps the ticket page
// and the # autocomplete from hitting Discord on every keystroke/refresh.
const CHANNEL_TTL_MS = 5 * 60_000;

const MEMBER_NAME_TTL_MS = 10 * 60_000;

const globalCache = globalThis as typeof globalThis & {
  __servansChannelCache?: {
    guildId: string;
    at: number;
    channels: LookupChannel[];
  };
  __servansMemberNameCache?: Map<string, { name: string; at: number }>;
};

function memberNameCache(): Map<string, { name: string; at: number }> {
  if (!globalCache.__servansMemberNameCache) {
    globalCache.__servansMemberNameCache = new Map();
  }
  return globalCache.__servansMemberNameCache;
}

/** Text-like guild channels that can appear in a #mention. */
export async function guildChannels(config: BotConfig): Promise<LookupChannel[]> {
  if (!config.guildId) {
    return [];
  }
  const cached = globalCache.__servansChannelCache;
  if (cached && cached.guildId === config.guildId && Date.now() - cached.at < CHANNEL_TTL_MS) {
    return cached.channels;
  }
  const channels = await getGuildChannels(config.guildId);
  const usable = channels
    .filter((channel) => [0, 5, 15].includes(channel.type))
    .sort((a, b) => a.position - b.position)
    .map((channel) => ({
      id: channel.id,
      name: channel.name,
      type: channel.type,
      parentId: channel.parent_id,
    }));
  globalCache.__servansChannelCache = {
    guildId: config.guildId,
    at: Date.now(),
    channels: usable,
  };
  return usable;
}

function memberName(member: DiscordMember): string {
  return member.nick || member.user.global_name || member.user.username;
}

/**
 * Resolves display names for stored @mentions so old messages keep showing
 * names on the website. Results are cached briefly to avoid an API call on
 * every ticket refresh.
 */
export async function resolveMemberNames(
  config: BotConfig,
  userIds: string[],
): Promise<Record<string, string>> {
  if (!config.guildId) {
    return {};
  }
  const cache = memberNameCache();
  const names: Record<string, string> = {};
  await Promise.all(
    userIds.slice(0, 25).map(async (userId) => {
      const key = `${config.guildId}:${userId}`;
      const cached = cache.get(key);
      if (cached && Date.now() - cached.at < MEMBER_NAME_TTL_MS) {
        names[userId] = cached.name;
        return;
      }
      try {
        const member = await getGuildMember(config.guildId as string, userId);
        if (!member) return;
        const name = memberName(member);
        cache.set(key, { name, at: Date.now() });
        names[userId] = name;
      } catch (error) {
        console.error(`[lookup] Could not resolve the member name for ${userId}:`, error);
      }
    }),
  );
  return names;
}

export async function guildMemberSearch(
  config: BotConfig,
  query: string,
  limit = 10,
): Promise<LookupMember[]> {
  const trimmed = query.trim();
  if (!config.guildId || !trimmed) {
    return [];
  }
  const members = await searchGuildMembers(config.guildId, trimmed, limit);
  return members.map((member) => ({
    id: member.user.id,
    name: memberName(member),
    username: member.user.username,
    avatar: member.user.avatar,
    rank: staffRank(member.roles, config),
  }));
}
