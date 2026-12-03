"use client";

import { useState } from "react";
import {
  Check,
  Crown,
  Loader2,
  Megaphone,
  Plus,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import {
  CHANGELOG_KINDS,
  MAX_CHANGELOG_ENTRIES,
  formatChangelogDate,
  type ChangelogKind,
} from "@shared/changelog";
import type { BotConfig, ChangelogTarget } from "@shared/types";
import {
  ChannelSelect,
  Field,
  RolePicker,
  type ChannelOption,
  type RoleOption,
} from "@/components/editor/fields";

type Entry = { id: string; kind: ChangelogKind; text: string };

type Notice = { tone: "ok" | "error"; text: string };

function today(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function newEntry(): Entry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    kind: "added",
    text: "",
  };
}

export function ChangelogComposer({
  initialConfig,
  channels,
  roles,
  guildName,
  guildError,
}: {
  initialConfig: BotConfig;
  channels: ChannelOption[];
  roles: RoleOption[];
  guildName: string | null;
  guildError: string | null;
}) {
  const [config, setConfig] = useState<BotConfig>(initialConfig);
  const [target, setTarget] = useState<ChangelogTarget>("standard");
  const [date, setDate] = useState(today());
  const [entries, setEntries] = useState<Entry[]>([newEntry()]);
  const [saving, setSaving] = useState(false);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [sending, setSending] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<Notice | null>(null);
  const [sendNotice, setSendNotice] = useState<Notice | null>(null);
  const [result, setResult] = useState<{ channelId: string; messageId: string } | null>(null);

  const premium = target === "premium";
  const channelId = premium ? config.changelog.premiumChannelId : config.changelog.channelId;
  const roleIds = premium
    ? config.changelog.premiumPingRoleIds
    : config.changelog.pingRoleIds;
  const channelName = channels.find((channel) => channel.id === channelId)?.name;

  function patchChangelog(patch: Partial<BotConfig["changelog"]>) {
    setConfig((previous) => ({
      ...previous,
      changelog: { ...previous.changelog, ...patch },
    }));
    setSettingsDirty(true);
  }

  function updateEntry(id: string, patch: Partial<Entry>) {
    setEntries((previous) =>
      previous.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
  }

  function addEntry() {
    setEntries((previous) =>
      previous.length >= MAX_CHANGELOG_ENTRIES ? previous : [...previous, newEntry()],
    );
  }

  function removeEntry(id: string) {
    setEntries((previous) =>
      previous.length <= 1 ? previous : previous.filter((entry) => entry.id !== id),
    );
  }

  async function saveSettings(): Promise<boolean> {
    if (saving) return false;
    setSaving(true);
    setSettingsNotice(null);
    try {
      const response = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        config?: BotConfig;
        error?: string;
      };
      if (!response.ok) {
        setSettingsNotice({
          tone: "error",
          text: data.error ?? "Could not save the changelog settings.",
        });
        return false;
      }
      if (data.config) {
        setConfig(data.config);
      }
      setSettingsDirty(false);
      setSettingsNotice({ tone: "ok", text: "Changelog settings saved." });
      return true;
    } catch {
      setSettingsNotice({
        tone: "error",
        text: "Could not reach the dashboard. Try again.",
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function sendChangelog() {
    if (sending) return;
    setSendNotice(null);
    setResult(null);

    const filled = entries.filter((entry) => entry.text.trim().length > 0);
    if (filled.length === 0) {
      setSendNotice({ tone: "error", text: "Add at least one changelog entry first." });
      return;
    }
    if (!channelId) {
      setSendNotice({
        tone: "error",
        text: "Choose a channel for this changelog type in the settings above.",
      });
      return;
    }

    setSending(true);
    try {
      // Make sure the server has the latest channel/role selection.
      if (settingsDirty) {
        const saved = await saveSettings();
        if (!saved) {
          setSendNotice({
            tone: "error",
            text: "Could not save the destination settings, so nothing was sent.",
          });
          return;
        }
      }

      const response = await fetch("/api/changelog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          date,
          entries: filled.map((entry) => ({ kind: entry.kind, text: entry.text })),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        channelId?: string;
        messageId?: string;
      };
      if (!response.ok || !data.messageId || !data.channelId) {
        setSendNotice({
          tone: "error",
          text: data.error ?? "Could not send the changelog.",
        });
        return;
      }
      setResult({ channelId: data.channelId, messageId: data.messageId });
      setSendNotice({
        tone: "ok",
        text: `Changelog posted${channelName ? ` to #${channelName}` : ""}.`,
      });
      setEntries([newEntry()]);
    } catch {
      setSendNotice({
        tone: "error",
        text: "Could not reach the dashboard. Try again.",
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-white">Destinations</p>
            <p className="mt-0.5 max-w-2xl text-xs leading-5 text-ink-500">
              Each changelog type posts to its own channel and pings its own role. Leave the ping
              roles empty to post without a ping.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void saveSettings()}
            disabled={saving}
            className="btn-secondary h-8 px-3 text-xs"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save settings
          </button>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Megaphone className="h-3.5 w-3.5 text-ink-400" /> Changelogs
            </p>
            <Field label="Channel">
              <ChannelSelect
                value={config.changelog.channelId}
                onChange={(value) => patchChangelog({ channelId: value })}
                channels={channels}
                type={[0, 5]}
                noneLabel="No channel"
              />
            </Field>
            <Field label="Ping roles" hint="Only these roles can be mentioned in the post.">
              <RolePicker
                selected={config.changelog.pingRoleIds}
                onChange={(value) => patchChangelog({ pingRoleIds: value })}
                roles={roles}
              />
            </Field>
          </div>

          <div className="space-y-3 rounded-md border border-white/[0.07] bg-white/[0.02] p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Crown className="h-3.5 w-3.5 text-ink-400" /> Premium changelogs
            </p>
            <Field label="Channel">
              <ChannelSelect
                value={config.changelog.premiumChannelId}
                onChange={(value) => patchChangelog({ premiumChannelId: value })}
                channels={channels}
                type={[0, 5]}
                noneLabel="No channel"
              />
            </Field>
            <Field label="Ping roles" hint="Only these roles can be mentioned in the post.">
              <RolePicker
                selected={config.changelog.premiumPingRoleIds}
                onChange={(value) => patchChangelog({ premiumPingRoleIds: value })}
                roles={roles}
              />
            </Field>
          </div>
        </div>

        {guildError && <p className="mt-3 text-[11px] text-amber-300">{guildError}</p>}
        {settingsNotice && (
          <p
            className={`mt-3 text-[11px] ${
              settingsNotice.tone === "ok" ? "text-emerald-300" : "text-red-300"
            }`}
          >
            {settingsNotice.text}
          </p>
        )}
      </section>

      <section className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-white">New changelog</p>
            <p className="mt-0.5 text-xs text-ink-500">
              Add the changes, pick where they belong, then send one container to Discord.
            </p>
          </div>
          <div className="segmented">
            <button
              type="button"
              onClick={() => setTarget("standard")}
              className={`segmented-item ${!premium ? "segmented-item-active" : ""}`}
            >
              <Megaphone className="h-3.5 w-3.5" /> Changelogs
            </button>
            <button
              type="button"
              onClick={() => setTarget("premium")}
              className={`segmented-item ${premium ? "segmented-item-active" : ""}`}
            >
              <Crown className="h-3.5 w-3.5" /> Premium
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <Field label="Date" className="w-auto">
            <input
              type="date"
              className="input w-auto"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          <p className="pb-2 text-[11px] text-ink-500">{formatChangelogDate(date)}</p>
          {guildName && (
            <p className="ml-auto pb-2 text-[11px] text-ink-500">
              Server: <span className="text-ink-300">{guildName}</span>
            </p>
          )}
        </div>

        <div className="mt-4 space-y-2">
          {entries.map((entry) => (
            <div key={entry.id} className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                className="select w-auto sm:w-[150px]"
                value={entry.kind}
                onChange={(event) =>
                  updateEntry(entry.id, { kind: event.target.value as ChangelogKind })
                }
                aria-label="Change type"
              >
                {CHANGELOG_KINDS.map((kind) => (
                  <option key={kind.id} value={kind.id}>
                    {kind.emoji} {kind.label}
                  </option>
                ))}
              </select>
              <input
                className="input flex-1"
                value={entry.text}
                maxLength={500}
                placeholder="Describe what changed…"
                onChange={(event) => updateEntry(entry.id, { text: event.target.value })}
              />
              <button
                type="button"
                onClick={() => removeEntry(entry.id)}
                disabled={entries.length <= 1}
                className="grid h-9 w-9 shrink-0 place-items-center rounded text-ink-500 transition-colors hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
                aria-label="Remove entry"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={addEntry}
          disabled={entries.length >= MAX_CHANGELOG_ENTRIES}
          className="btn-ghost mt-3 h-8 px-2.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" /> Add entry
        </button>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
          <p className="text-[11px] text-ink-500">
            {channelId ? (
              <>
                Posts to{" "}
                <span className="text-ink-300">
                  #{channelName ?? channelId}
                </span>
                {roleIds.length > 0 ? " and pings its role." : " without a ping."}
              </>
            ) : (
              <span className="text-amber-300">
                No channel set for {premium ? "premium changelogs" : "changelogs"} yet.
              </span>
            )}
          </p>
          <button
            type="button"
            onClick={() => void sendChangelog()}
            disabled={sending || !channelId}
            className="btn-primary"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {premium ? "Send premium changelog" : "Send changelog"}
          </button>
        </div>

        {sendNotice && (
          <div
            className={`mt-3 flex flex-wrap items-center gap-2 text-[11px] ${
              sendNotice.tone === "ok" ? "text-emerald-300" : "text-red-300"
            }`}
          >
            {sendNotice.tone === "ok" && <Check className="h-3.5 w-3.5" />}
            {sendNotice.text}
            {result && config.guildId && (
              <a
                href={`https://discord.com/channels/${config.guildId}/${result.channelId}/${result.messageId}`}
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                Open in Discord →
              </a>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
