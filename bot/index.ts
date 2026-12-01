import {
  ActivityType,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type GuildMember,
  type Interaction,
  type TextChannel,
} from "discord.js";
import { readConfig } from "../shared/config";
import { accessForRoles } from "../shared/access";
import { botToken, getGuildMember } from "../shared/discord";
import {
  MESSAGE_FLAG_COMPONENTS_V2,
  renderNotice,
  renderPanelComponents,
} from "../shared/panel";
import { claimTicket, closeTicket, createTicket, TicketError } from "../shared/tickets";
import { getStore } from "../shared/store";
import { computeStats, formatDuration } from "../shared/stats";
import type { BotConfig, TicketCategory } from "../shared/types";

function rolesOf(interaction: Interaction): string[] {
  const member = interaction.member;
  if (!member) {
    return [];
  }
  const maybeMember = member as GuildMember;
  if (maybeMember.roles && "cache" in maybeMember.roles) {
    return Array.from(maybeMember.roles.cache.keys());
  }
  const rawRoles = (member as unknown as { roles?: string[] }).roles;
  return Array.isArray(rawRoles) ? rawRoles : [];
}

function displayName(interaction: Interaction): string {
  const member = interaction.member as GuildMember | null;
  if (member && "displayName" in member && member.displayName) {
    return member.displayName;
  }
  return interaction.user.globalName || interaction.user.username;
}

async function ephemeralNotice(
  interaction: any,
  title: string,
  body: string,
  color?: string,
): Promise<void> {
  await interaction.reply({
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    components: renderNotice(title, body, color) as never,
    allowedMentions: { parse: [] },
  });
}

function findCategory(config: BotConfig, id: string): TicketCategory | null {
  return config.tickets.categories.find((category) => category.id === id) ?? null;
}

async function handleOpenTicket(interaction: any, categoryId: string): Promise<void> {
  const config = await readConfig();
  const category = findCategory(config, categoryId);
  if (!category) {
    await ephemeralNotice(interaction, "Unknown category", "This ticket category no longer exists.", "#ed4245");
    return;
  }
  if (!interaction.guildId || interaction.guildId !== config.guildId) {
    await ephemeralNotice(interaction, "Unavailable", "Tickets can only be opened in the configured server.", "#ed4245");
    return;
  }
  if (interaction.user.bot) {
    return;
  }

  try {
    const ticket = await createTicket({
      config,
      category,
      guildId: config.guildId,
      user: {
        id: interaction.user.id,
        username: interaction.user.username,
        avatar: interaction.user.avatar,
      },
    });
    await interaction.reply({
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
      components: renderNotice(
        "Ticket opened",
        `Your private channel is ready: <#${ticket.channelId}>\nA member of the team will be with you shortly.`,
        "#3ba55d",
      ) as never,
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    const message =
      error instanceof TicketError
        ? error.message
        : "Something went wrong while opening your ticket. Please try again in a moment.";
    console.error("[bot] Open ticket failed:", error);
    await ephemeralNotice(interaction, "Could not open ticket", message, "#ed4245");
  }
}

async function currentTicket(channelId: string) {
  const store = getStore();
  const tickets = await store.listTickets();
  return tickets.find((ticket) => ticket.channelId === channelId) ?? null;
}

async function handleClaim(interaction: any, ticketId: string): Promise<void> {
  const config = await readConfig();
  const access = accessForRoles(rolesOf(interaction), config);
  if (!access.canUseTickets) {
    await ephemeralNotice(interaction, "No permission", "You do not have a role that can handle tickets.", "#ed4245");
    return;
  }
  const store = getStore();
  const ticket = await store.getTicket(ticketId);
  if (!ticket) {
    await ephemeralNotice(interaction, "Unknown ticket", "This ticket could not be found.", "#ed4245");
    return;
  }
  try {
    const updated = await claimTicket(
      ticket,
      { id: interaction.user.id, name: displayName(interaction) },
      config,
    );
    await ephemeralNotice(
      interaction,
      "Ticket claimed",
      `You are now handling ticket **#${String(updated.number).padStart(4, "0")}**.`,
      "#3ba55d",
    );
  } catch (error) {
    const message = error instanceof TicketError ? error.message : "Could not claim this ticket.";
    await ephemeralNotice(interaction, "Could not claim", message, "#ed4245");
  }
}

async function handleClosePrompt(interaction: any, ticketId: string): Promise<void> {
  const config = await readConfig();
  const access = accessForRoles(rolesOf(interaction), config);
  const store = getStore();
  const ticket = await store.getTicket(ticketId);
  if (!ticket) {
    await ephemeralNotice(interaction, "Unknown ticket", "This ticket could not be found.", "#ed4245");
    return;
  }
  const isOpener = ticket.userId === interaction.user.id;
  if (!access.canUseTickets && !(isOpener && config.tickets.allowUserClose)) {
    await ephemeralNotice(
      interaction,
      "No permission",
      "You do not have permission to close this ticket.",
      "#ed4245",
    );
    return;
  }
  await interaction.reply({
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    components: [
      ...renderNotice(
        "Close this ticket?",
        "A transcript will be saved and the channel will be deleted. This cannot be undone.",
        "#ed4245",
      ),
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 4,
            label: "Close and transcript",
            custom_id: `ticket_confirm:${ticket.id}`.slice(0, 100),
          },
          {
            type: 2,
            style: 2,
            label: "Cancel",
            custom_id: `ticket_cancel:${ticket.id}`.slice(0, 100),
          },
        ],
      },
    ] as never,
    allowedMentions: { parse: [] },
  });
}

async function handleCloseConfirm(interaction: any, ticketId: string): Promise<void> {
  const config = await readConfig();
  const access = accessForRoles(rolesOf(interaction), config);
  const store = getStore();
  const ticket = await store.getTicket(ticketId);
  if (!ticket || ticket.status === "closed") {
    await interaction.update({
      flags: MessageFlags.IsComponentsV2,
      components: renderNotice("Already closed", "This ticket has already been closed.", "#ed4245") as never,
    });
    return;
  }
  const isOpener = ticket.userId === interaction.user.id;
  if (!access.canUseTickets && !(isOpener && config.tickets.allowUserClose)) {
    await interaction.update({
      flags: MessageFlags.IsComponentsV2,
      components: renderNotice("No permission", "You cannot close this ticket.", "#ed4245") as never,
    });
    return;
  }

  await interaction.deferUpdate();
  try {
    await closeTicket({
      config,
      ticket,
      actor: { id: interaction.user.id, name: displayName(interaction) },
      reason: "Closed from ticket buttons",
    });
  } catch (error) {
    console.error("[bot] Close failed:", error);
    if (interaction.channel) {
      await interaction.channel
        .send("Could not finish closing this ticket. A team member should check the bot logs.")
        .catch(() => undefined);
    }
  }
}

async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const config = await readConfig();
  const access = accessForRoles(rolesOf(interaction), config);

  if (interaction.commandName === "panel") {
    if (!access.canEdit) {
      await ephemeralNotice(interaction, "No permission", "Only administrators and CEOs can publish the panel.", "#ed4245");
      return;
    }
    const target = (interaction.options.getChannel("channel") ?? interaction.channel) as TextChannel | null;
    if (!target || !("send" in target)) {
      await ephemeralNotice(interaction, "No channel", "Pick a text channel for the panel.", "#ed4245");
      return;
    }
    try {
      const message = await target.send({
        flags: MessageFlags.IsComponentsV2,
        components: renderPanelComponents(config) as never,
        allowedMentions: { parse: [] },
      });
      await ephemeralNotice(
        interaction,
        "Panel published",
        `The ticket panel was posted in <#${target.id}> ([jump to message](${message.url})).`,
        "#3ba55d",
      );
    } catch (error) {
      console.error("[bot] Panel publish failed:", error);
      await ephemeralNotice(
        interaction,
        "Could not publish",
        "Discord rejected the panel. Check the channel permissions and the container configuration.",
        "#ed4245",
      );
    }
    return;
  }

  if (interaction.commandName === "stats") {
    if (!access.canViewStats) {
      await ephemeralNotice(interaction, "No permission", "Only administrators and CEOs can view statistics.", "#ed4245");
      return;
    }
    const stats = computeStats(config, await getStore().listTickets());
    const top = stats.byStaff.slice(0, 5);
    await interaction.reply({
      flags: MessageFlags.IsComponentsV2,
      components: [
        {
          type: 17,
          accent_color: 0x3291ff,          components: [
            { type: 10, content: "## Ticket statistics" },
            {
              type: 10,
              content: [
                `**Total** ${stats.total} · **Open** ${stats.open} · **Closed** ${stats.closed}`,
                `**Unclaimed** ${stats.unclaimed} · **Avg first response** ${formatDuration(stats.avgFirstResponseMs)}`,
                `**Handled this week** ${stats.createdLast7} opened · **This month** ${stats.createdLast30} opened`,
              ].join("\n"),
            },
            { type: 14, divider: true, spacing: 1 },
            {
              type: 10,
              content:
                top.length === 0
                  ? "No tickets have been handled yet."
                  : `**Most tickets handled**\n${top
                      .map(
                        (staff, index) =>
                          `${index + 1}. **${staff.name}** — ${staff.handled} handled (${staff.claimed} claimed, ${staff.closed} closed)`,
                      )
                      .join("\n")}`,
            },
          ],
        },
      ] as never,
      allowedMentions: { parse: [] },
    });
    return;
  }

  if (interaction.commandName === "claim" || interaction.commandName === "close") {
    if (!interaction.channelId) {
      return;
    }
    const ticket = await currentTicket(interaction.channelId);
    if (!ticket) {
      await ephemeralNotice(interaction, "Not a ticket", "This command only works inside a ticket channel.", "#ed4245");
      return;
    }
    if (interaction.commandName === "claim") {
      await handleClaim(interaction, ticket.id);
    } else {
      await handleClosePrompt(interaction, ticket.id);
    }
  }
}

async function main(): Promise<void> {
  const token = botToken();
  if (!token) {
    console.error("DISCORD_TOKEN is missing. Add it to your .env file, then start the bot again.");
    process.exit(1);
  }
  const config = await readConfig();
  if (!config.guildId) {
    console.error("config.json has no guildId. Set it in the dashboard or config.json before starting the bot.");
    process.exit(1);
  }

  await getStore().init();

  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  const commands = [
    new SlashCommandBuilder()
      .setName("panel")
      .setDescription("Publish the ticket panel in a channel")
      .addChannelOption((option) =>
        option.setName("channel").setDescription("Where to post the panel (defaults to this channel)"),
      ),
    new SlashCommandBuilder().setName("stats").setDescription("Show ticket statistics"),
    new SlashCommandBuilder().setName("claim").setDescription("Claim the ticket in this channel"),
    new SlashCommandBuilder().setName("close").setDescription("Close the ticket in this channel"),
  ].map((command) => command.toJSON());

  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`[bot] Logged in as ${readyClient.user.tag}`);
    readyClient.user.setPresence({
      status: "online",
      activities: [{ name: "ServAns support", type: ActivityType.Watching }],
    });
    try {
      const rest = new REST({ version: "10" }).setToken(token);
      await rest.put(Routes.applicationGuildCommands(readyClient.user.id, config.guildId), {
        body: commands,
      });
      console.log(`[bot] Registered slash commands in guild ${config.guildId}`);
    } catch (error) {
      console.error("[bot] Could not register slash commands:", error);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (interaction.isChatInputCommand()) {
        await handleCommand(interaction);
        return;
      }
      if (!interaction.isButton()) {
        return;
      }
      const [action, value] = interaction.customId.split(":");
      if (action === "ticket_open" && value) {
        await handleOpenTicket(interaction, value);
      } else if (action === "ticket_claim" && value) {
        await handleClaim(interaction, value);
      } else if (action === "ticket_close" && value) {
        await handleClosePrompt(interaction, value);
      } else if (action === "ticket_confirm" && value) {
        await handleCloseConfirm(interaction, value);
      } else if (action === "ticket_cancel") {
        await interaction.update({
          flags: MessageFlags.IsComponentsV2,
          components: renderNotice("Cancelled", "The ticket was left open.", "#3291ff") as never,
        });
      }
    } catch (error) {
      console.error("[bot] Interaction failed:", error);
      try {
        if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
          await interaction.reply({
            flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
            components: renderNotice(
              "Something went wrong",
              "The action could not be completed. Please try again, or tell an administrator.",
              "#ed4245",
            ) as never,
          });
        }
      } catch {
        // The interaction may have expired; nothing else to do.
      }
    }
  });

  client.on(Events.Error, (error) => console.error("[bot] Gateway error:", error));

  await client.login(token);
}

main().catch((error) => {
  console.error("[bot] Fatal error:", error);
  process.exit(1);
});
