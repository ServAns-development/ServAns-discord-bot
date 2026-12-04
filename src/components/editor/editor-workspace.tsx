"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Crown,
  LayoutTemplate,
  ListChecks,
  Loader2,
  MessageSquare,
  PartyPopper,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Tags,
  Ticket,
} from "lucide-react";
import type { BotConfig } from "@shared/types";
import { ChannelSelect, Field, RolePicker, Toggle, type ChannelOption, type RoleOption } from "./fields";
import { PanelEditor } from "./panel-editor";
import { CategoriesEditor } from "./categories-editor";
import { TagsEditor } from "./tags-editor";
import { SnippetsEditor } from "./snippets-editor";
import { WelcomeEditor } from "./welcome-editor";

type Tab =
  | "create"
  | "tickets"
  | "welcome"
  | "categories"
  | "tags"
  | "snippets"
  | "general"
  | "roles";

export type EditorMode = "containers" | "config";

const TABS: { id: Tab; label: string; icon: typeof LayoutTemplate }[] = [
  { id: "create", label: "Create", icon: Sparkles },
  { id: "tickets", label: "Tickets", icon: Ticket },
  { id: "welcome", label: "Welcome", icon: PartyPopper },
  { id: "categories", label: "Categories", icon: ListChecks },
  { id: "tags", label: "Tags", icon: Tags },
  { id: "snippets", label: "Snippets", icon: MessageSquare },
  { id: "general", label: "General", icon: Settings2 },
  { id: "roles", label: "Roles & access", icon: ShieldCheck },
];

const TAB_GROUPS: Record<EditorMode, Tab[]> = {
  containers: ["create", "tickets", "welcome"],
  config: ["general", "categories", "tags", "snippets", "roles"],
};

type Notice = { tone: "ok" | "error"; text: string } | null;

export function EditorWorkspace({
  mode = "containers",
  initialConfig,
  channels,
  roles,
  guildName,
  guildError,
}: {
  mode?: EditorMode;
  initialConfig: BotConfig;
  channels: ChannelOption[];
  roles: RoleOption[];
  guildName: string | null;
  guildError: string | null;
}) {
  const isConfig = mode === "config";
  const [config, setConfig] = useState<BotConfig>(initialConfig);
  const [saved, setSaved] = useState(JSON.stringify(initialConfig));
  const [tab, setTab] = useState<Tab>(isConfig ? "general" : "create");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const visibleTabs = TABS.filter((entry) => TAB_GROUPS[mode].includes(entry.id));
  const dirty = JSON.stringify(config) !== saved;

  async function persist(showNotice = true): Promise<BotConfig | null> {
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        config?: BotConfig;
      };
      if (!response.ok || !data.config) {
        setNotice({ tone: "error", text: data.error ?? "Could not save the configuration." });
        return null;
      }
      setConfig(data.config);
      setSaved(JSON.stringify(data.config));
      if (showNotice) {
        setNotice({ tone: "ok", text: "Saved to MongoDB." });
      }
      return data.config;
    } catch {
      setNotice({ tone: "error", text: "Could not reach the dashboard. Try again." });
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function publish() {
    setNotice(null);
    const persisted = await persist(false);
    if (!persisted) {
      return;
    }
    setPublishing(true);
    try {
      const response = await fetch("/api/panel/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        config?: BotConfig;
        edited?: boolean;
      };
      if (!response.ok) {
        setNotice({ tone: "error", text: data.error ?? "Could not publish the panel." });
        return;
      }
      if (data.config) {
        setConfig(data.config);
        setSaved(JSON.stringify(data.config));
      }
      setNotice({
        tone: "ok",
        text: data.edited
          ? "Panel updated in Discord and configuration saved."
          : "Panel sent to Discord and configuration saved.",
      });
    } catch {
      setNotice({ tone: "error", text: "Could not reach the dashboard. Try again." });
    } finally {
      setPublishing(false);
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!saving) {
          void persist();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-ink-500">
            {config.appName} · {isConfig ? "Configuration" : "Admin"}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              {isConfig ? "Config manager" : "Container editor"}
            </h1>
            {dirty && (
              <span className="badge border-amber-400/20 bg-amber-400/10 text-amber-300">
                Unsaved changes
              </span>
            )}
          </div>
          <p className="mt-1 max-w-2xl text-sm text-ink-400">
            {isConfig
              ? "Manage server settings, ticket categories, roles and dashboard access."
              : "Create one-off containers, design the ticket panel and welcome message, then send them to Discord."}{" "}
            Everything is stored in <code className="kbd">MongoDB</code>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={isConfig ? "/editor" : "/config"} className="btn-ghost">
            {isConfig ? (
              <LayoutTemplate className="h-4 w-4" />
            ) : (
              <Settings2 className="h-4 w-4" />
            )}
            {isConfig ? "Container editor" : "Config manager"}
          </Link>
          <Link href="/tickets" className="btn-ghost">
            <Ticket className="h-4 w-4" /> Tickets
          </Link>
          <button
            type="button"
            onClick={() => persist()}
            disabled={saving || publishing}
            className="btn-secondary"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save
          </button>
          {!isConfig && tab === "tickets" && (
            <button
              type="button"
              onClick={publish}
              disabled={saving || publishing}
              className="btn-primary"
            >
              {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Publish panel
            </button>
          )}
        </div>
      </div>

      {(guildError || !config.guildId) && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3 text-xs leading-5 text-amber-200/90">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium text-amber-200">
              {config.guildId ? "Discord data is unavailable" : "Set your Discord server ID"}
            </p>
            <p className="mt-0.5 text-amber-200/70">
              {guildError ??
                "Add the guild ID in General so the bot knows which server to serve. You can still edit everything here."}
            </p>
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-xs leading-5 ${
            notice.tone === "ok"
              ? "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200"
              : "border-red-500/20 bg-red-500/[0.06] text-red-200"
          }`}
        >
          {notice.tone === "ok" ? (
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          {notice.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="segmented">
          {visibleTabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => setTab(entry.id)}
              className={`segmented-item ${tab === entry.id ? "segmented-item-active" : ""}`}
            >
              <entry.icon className="h-3.5 w-3.5" />
              {entry.label}
            </button>
          ))}
        </div>
        {guildName && (
          <span className="text-[11px] text-ink-500">
            Connected to <span className="text-ink-300">{guildName}</span>
          </span>
        )}
      </div>

      {tab === "create" && (
        <PanelEditor mode="create" config={config} onChange={setConfig} channels={channels} />
      )}

      {tab === "tickets" && (
        <PanelEditor mode="tickets" config={config} onChange={setConfig} channels={channels} />
      )}

      {tab === "welcome" && (
        <WelcomeEditor config={config} onChange={setConfig} channels={channels} />
      )}

      {tab === "categories" && (
        <CategoriesEditor config={config} onChange={setConfig} channels={channels} roles={roles} />
      )}

      {tab === "tags" && <TagsEditor config={config} onChange={setConfig} />}

      {tab === "snippets" && <SnippetsEditor config={config} onChange={setConfig} />}

      {tab === "general" && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
          <div className="card p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="App name" hint="Shown in the dashboard and transcript footer.">
                <input
                  className="input"
                  value={config.appName}
                  maxLength={60}
                  onChange={(event) =>
                    setConfig({ ...config, appName: event.target.value })
                  }
                />
              </Field>
              <Field
                label="Discord server ID"
                hint="Right-click your server with Developer Mode on → Copy Server ID."
              >
                <input
                  className="input font-mono text-xs"
                  value={config.guildId}
                  placeholder="123456789012345678"
                  onChange={(event) => setConfig({ ...config, guildId: event.target.value })}
                />
              </Field>
              <Field
                label="Transcript channel"
                hint="Closed tickets upload their HTML transcript here. Optional."
              >
                <ChannelSelect
                  value={config.tickets.transcriptChannelId}
                  onChange={(value) =>
                    setConfig({
                      ...config,
                      tickets: { ...config.tickets, transcriptChannelId: value },
                    })
                  }
                  channels={channels}
                  type={0}
                  noneLabel="Do not upload transcripts"
                />
              </Field>
              <Field
                label="New-ticket notifications"
                hint="New tickets ping the category roles here. Falls back to the transcript channel."
              >
                <ChannelSelect
                  value={config.tickets.notifyChannelId}
                  onChange={(value) =>
                    setConfig({
                      ...config,
                      tickets: { ...config.tickets, notifyChannelId: value },
                    })
                  }
                  channels={channels}
                  type={0}
                  noneLabel="Use the transcript channel"
                />
              </Field>
              <Field
                label="Default thread channel"
                hint="Fallback parent channel for private ticket threads."
              >
                <ChannelSelect
                  value={config.tickets.threadChannelId}
                  onChange={(value) =>
                    setConfig({
                      ...config,
                      tickets: { ...config.tickets, threadChannelId: value },
                    })
                  }
                  channels={channels}
                  type={0}
                  noneLabel="Choose a channel"
                />
              </Field>
              <Field
                label="Channel name template"
                hint="Tokens: {number}, {username}, {category}."
              >
                <input
                  className="input font-mono text-xs"
                  value={config.tickets.nameTemplate}
                  maxLength={80}
                  onChange={(event) =>
                    setConfig({
                      ...config,
                      tickets: { ...config.tickets, nameTemplate: event.target.value },
                    })
                  }
                />
              </Field>
              <Field label="Max open tickets per user" hint="Between 1 and 25.">
                <input
                  type="number"
                  className="input"
                  min={1}
                  max={25}
                  value={config.tickets.maxOpenPerUser}
                  onChange={(event) =>
                    setConfig({
                      ...config,
                      tickets: {
                        ...config.tickets,
                        maxOpenPerUser: Number(event.target.value) || 1,
                      },
                    })
                  }
                />
              </Field>
              <div className="sm:col-span-2">
                <Toggle
                  checked={config.tickets.allowUserClose}
                  onChange={(value) =>
                    setConfig({
                      ...config,
                      tickets: { ...config.tickets, allowUserClose: value },
                    })
                  }
                  label="Let users close their own tickets"
                  hint="When enabled, the person who opened a ticket can close it from Discord. Staff can always close tickets."
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="card p-4">
              <p className="text-sm font-medium text-white">Bot credentials</p>
              <p className="mt-1 text-xs leading-5 text-ink-500">
                The bot token and OAuth client secret live in <code className="kbd">.env</code>, never
                in config.json or the browser.
              </p>
              <div className="mt-3 space-y-1 font-mono text-[10px] text-ink-500">
                <p><span className="text-ink-400">DISCORD_TOKEN</span> · bot token</p>
                <p><span className="text-ink-400">DISCORD_CLIENT_ID</span> · OAuth client</p>
                <p><span className="text-ink-400">DISCORD_CLIENT_SECRET</span> · OAuth secret</p>
                <p><span className="text-ink-400">MONGODB_URI</span> · configuration, tickets, uploads</p>
              </div>
            </div>
            <div className="card p-4">
              <p className="text-sm font-medium text-white">Publishing</p>
              <p className="mt-1 text-xs leading-5 text-ink-500">
                Save stores the configuration in MongoDB. Open the <strong>Container editor</strong>{" "}
                to publish the panel or send a one-off copy to a channel.
              </p>
            </div>
            {guildName && (
              <div className="card p-4">
                <p className="text-sm font-medium text-white">Loaded from Discord</p>
                <p className="mt-1 text-xs text-ink-500">
                  {channels.length} channels · {roles.length} roles from{" "}
                  <span className="text-ink-300">{guildName}</span>
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "roles" && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="card p-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-300" />
              <p className="text-sm font-medium text-white">CEOs</p>
              <span className="badge border-amber-400/20 bg-amber-400/10 text-amber-300">
                Rank 1
              </span>
            </div>
            <p className="mb-2 mt-1 text-xs leading-5 text-ink-500">
              Highest staff rank. Full access to tickets, statistics, the container editor and config
              manager, and can step into any claimed ticket.
            </p>
            <RolePicker
              selected={config.roles.ceoRoleIds}
              onChange={(value) => setConfig({ ...config, roles: { ...config.roles, ceoRoleIds: value } })}
              roles={roles}
            />
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-accent" />
              <p className="text-sm font-medium text-white">Administrators</p>
              <span className="badge border-accent/20 bg-accent/10 text-accent">Rank 2</span>
            </div>
            <p className="mb-2 mt-1 text-xs leading-5 text-ink-500">
              Full access: tickets, statistics, the container editor and config manager. Sits below
              CEOs in the staff hierarchy.
            </p>
            <RolePicker
              selected={config.roles.adminRoleIds}
              onChange={(value) => setConfig({ ...config, roles: { ...config.roles, adminRoleIds: value } })}
              roles={roles}
            />
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-300" />
              <p className="text-sm font-medium text-white">Discord moderators</p>
              <span className="badge border-sky-400/20 bg-sky-400/10 text-sky-300">Rank 3</span>
            </div>
            <p className="mb-2 mt-1 text-xs leading-5 text-ink-500">
              Can view the dashboard and handle tickets. No editor, config manager or statistics
              access.
            </p>
            <RolePicker
              selected={config.roles.moderatorRoleIds}
              onChange={(value) =>
                setConfig({ ...config, roles: { ...config.roles, moderatorRoleIds: value } })
              }
              roles={roles}
            />
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-2">
              <Ticket className="h-4 w-4 text-emerald-300" />
              <p className="text-sm font-medium text-white">Ticket access</p>
              <span className="badge border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
                Rank 4
              </span>
            </div>
            <p className="mb-2 mt-1 text-xs leading-5 text-ink-500">
              Additional roles that can open <code className="kbd">/tickets</code>. CEOs,
              administrators and moderators already have access.
            </p>
            <RolePicker
              selected={config.roles.ticketAccessRoleIds}
              onChange={(value) =>
                setConfig({ ...config, roles: { ...config.roles, ticketAccessRoleIds: value } })
              }
              roles={roles}
            />
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-300" />
              <p className="text-sm font-medium text-white">Premium members</p>
              <span className="badge border-amber-400/20 bg-amber-400/10 text-amber-300">
                Priority
              </span>
            </div>
            <p className="mb-2 mt-1 text-xs leading-5 text-ink-500">
              Tickets opened by these roles get premium priority: gold in Discord and highlighted
              in the dashboard. Premium tickets sort above standard tickets.
            </p>
            <RolePicker
              selected={config.roles.premiumRoleIds}
              onChange={(value) =>
                setConfig({ ...config, roles: { ...config.roles, premiumRoleIds: value } })
              }
              roles={roles}
            />
          </div>

          <p className="text-xs leading-5 text-ink-500 lg:col-span-2">
            Staff hierarchy: <span className="text-ink-300">CEO &gt; Administrator &gt; Discord
            moderator &gt; Ticket access</span>. Higher-ranked staff can step into, transfer or
            escalate tickets claimed by lower-ranked staff. Premium roles are separate: they do not
            grant staff access, but their tickets are marked as priority support. Access is checked
            against live Discord roles on every dashboard request (cached for 30 seconds). Removing
            a role in Discord removes dashboard access without signing out.
          </p>
        </div>
      )}
    </div>
  );
}
