import {
  getGuild,
  getGuildChannels,
  getGuildRoles,
  hasBotToken,
  type DiscordChannel,
} from "@shared/discord";
import type { BotConfig } from "@shared/types";

export type GuildData = {
  guildName: string | null;
  guildIcon: string | null;
  channels: { id: string; name: string; type: number; parent_id: string | null }[];
  roles: { id: string; name: string; color: number }[];
  error: string | null;
};

const EMPTY: GuildData = {
  guildName: null,
  guildIcon: null,
  channels: [],
  roles: [],
  error: null,
};

export async function loadGuildData(config: BotConfig): Promise<GuildData> {
  if (!config.guildId) {
    return { ...EMPTY, error: "Set the Discord server ID in General to load channels and roles." };
  }
  if (!hasBotToken()) {
    return {
      ...EMPTY,
      error: "DISCORD_TOKEN is missing from .env, so channels and roles cannot be loaded.",
    };
  }
  try {
    const [guild, channels, roles] = await Promise.all([
      getGuild(config.guildId),
      getGuildChannels(config.guildId),
      getGuildRoles(config.guildId),
    ]);
    const usableChannels: DiscordChannel[] = channels
      .filter((channel) => [0, 4, 5].includes(channel.type))
      .sort((a, b) => a.position - b.position);
    return {
      guildName: guild?.name ?? null,
      guildIcon: guild?.icon ?? null,
      channels: usableChannels.map((channel) => ({
        id: channel.id,
        name: channel.name,
        type: channel.type,
        parent_id: channel.parent_id,
      })),
      roles: roles
        .filter((role) => role.id !== config.guildId && !role.managed)
        .map((role) => ({ id: role.id, name: role.name, color: role.color })),
      error: null,
    };
  } catch (error) {
    console.error("[editor] Could not load Discord data:", error);
    return {
      ...EMPTY,
      error:
        "Could not load channels and roles from Discord. Check that the bot is in the server and DISCORD_TOKEN is valid. You can still type IDs by hand.",
    };
  }
}
