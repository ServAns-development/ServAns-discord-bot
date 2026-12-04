"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  BellRing,
  BookOpen,
  Check,
  Hash,
  Hourglass,
  Loader2,
  Lock,
  RefreshCw,
  Send,
  TrendingUp,
  Undo2,
  UserCheck,
  UserMinus,
  UserPlus,
  XCircle,
} from "lucide-react";
import type { TicketMessage, TicketSnippet, TicketTag } from "@shared/types";
import { TicketCommandMenu } from "./ticket-command-menu";

export type ChatMember = {
  id: string;
  name: string;
  username?: string;
  avatar?: string | null;
};

type PickerKind = "user" | "channel";

type PickerItem = {
  id: string;
  name: string;
  username?: string;
  avatar?: string | null;
};

type PickerState = {
  kind: PickerKind;
  query: string;
  /** Index of the @ or # character in the textarea. */
  start: number;
  items: PickerItem[];
  active: number;
  loading: boolean;
  error: string | null;
};

type MembersResponse = {
  members?: { id: string; name: string; username: string; avatar: string | null }[];
  error?: string;
};

type ChannelsResponse = {
  channels?: { id: string; name: string }[];
  error?: string;
};

function avatarFor(message: TicketMessage): string {
  if (message.authorAvatar) {
    return `https://cdn.discordapp.com/avatars/${message.authorId}/${message.authorAvatar}.png?size=64`;
  }
  let index = 0;
  try {
    index = Number((BigInt(message.authorId) >> 22n) % 6n);
  } catch {
    index = 0;
  }
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

function memberAvatar(id: string, avatar: string | null | undefined): string {
  if (avatar) {
    return `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=32`;
  }
  let index = 0;
  try {
    index = Number((BigInt(id) >> 22n) % 6n);
  } catch {
    index = 0;
  }
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function eventAppearance(kind: string): {
  icon: typeof BellRing;
  className: string;
} {
  if (kind === "claimed") {
    return {
      icon: UserCheck,
      className: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200",
    };
  }
  if (kind === "unclaimed") {
    return {
      icon: Undo2,
      className: "border-white/10 bg-white/[0.04] text-ink-300",
    };
  }
  if (kind === "transferred") {
    return {
      icon: ArrowRightLeft,
      className: "border-sky-400/20 bg-sky-400/[0.06] text-sky-200",
    };
  }
  if (kind === "escalated") {
    return {
      icon: TrendingUp,
      className: "border-red-400/20 bg-red-400/[0.06] text-red-200",
    };
  }
  if (kind === "helper-called") {
    return {
      icon: UserPlus,
      className: "border-sky-400/20 bg-sky-400/[0.06] text-sky-200",
    };
  }
  if (kind === "helper-removed") {
    return {
      icon: UserMinus,
      className: "border-white/10 bg-white/[0.04] text-ink-300",
    };
  }
  if (kind === "awaiting-user") {
    return {
      icon: Hourglass,
      className: "border-amber-400/20 bg-amber-400/[0.06] text-amber-200",
    };
  }
  if (kind === "awaiting-staff") {
    return {
      icon: Hourglass,
      className: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200",
    };
  }
  if (kind === "close-request-denied") {
    return {
      icon: XCircle,
      className: "border-white/10 bg-white/[0.04] text-ink-300",
    };
  }
  if (kind === "close-request-accepted") {
    return {
      icon: Check,
      className: "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200",
    };
  }
  return {
    icon: BellRing,
    className: "border-amber-400/20 bg-amber-400/[0.06] text-amber-100",
  };
}

/**
 * Looks at the text before the caret and finds an unfinished @name or #name
 * token. The token must start the line or follow whitespace so emails and
 * normal words do not open the picker.
 */
function detectToken(
  value: string,
  caret: number,
): { kind: PickerKind; query: string; start: number } | null {
  const before = value.slice(0, caret);
  const match = /(^|\s)([@#])([^\s@#]*)$/.exec(before);
  if (!match) {
    return null;
  }
  const query = match[3] ?? "";
  return {
    kind: match[2] === "@" ? "user" : "channel",
    query,
    start: caret - query.length - 1,
  };
}

function renderContent(
  content: string,
  mentionNames: Record<string, string>,
  channelNames: Record<string, string>,
): React.ReactNode[] {
  return content.split(/(<@!?\d+>|<#\d+>)/g).map((part, index) => {
    const userMatch = /^<@!?(\d+)>$/.exec(part);
    if (userMatch) {
      const name = mentionNames[userMatch[1]];
      return (
        <span
          key={index}
          className="rounded bg-accent/15 px-1 py-0.5 font-medium text-accent"
        >
          {name ? `@${name}` : "@user"}
        </span>
      );
    }
    const channelMatch = /^<#(\d+)>$/.exec(part);
    if (channelMatch) {
      const name = channelNames[channelMatch[1]];
      return (
        <span
          key={index}
          className="rounded bg-white/[0.08] px-1 py-0.5 font-medium text-ink-200"
        >
          #{name ?? "channel"}
        </span>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

export function TicketChat({
  ticketId,
  messages,
  canPost,
  closed,
  lockedReason = null,
  participants = [],
  mentionNames = {},
  channelNames = {},
  closeRequest = null,
  canNote = false,
  snippets = [],
  canClaim = false,
  canManage = false,
  canClose = false,
  canRequestClose = false,
  canCall = false,
  canTag = false,
  claimedBy = null,
  claimedByRank = 0,
  awaitingUser = false,
  calledMembers = [],
  tags = [],
  selectedTags = [],
}: {
  ticketId: string;
  messages: TicketMessage[];
  canPost: boolean;
  closed: boolean;
  lockedReason?: string | null;
  participants?: ChatMember[];
  mentionNames?: Record<string, string>;
  channelNames?: Record<string, string>;
  closeRequest?: { reason: string; requestedByName: string } | null;
  /** Staff can leave internal notes even when they cannot reply publicly. */
  canNote?: boolean;
  /** Canned responses offered in the composer. */
  snippets?: TicketSnippet[];
  /** Ticket actions exposed through the `/` command menu. */
  canClaim?: boolean;
  canManage?: boolean;
  canClose?: boolean;
  canRequestClose?: boolean;
  canCall?: boolean;
  canTag?: boolean;
  claimedBy?: string | null;
  claimedByRank?: number;
  awaitingUser?: boolean;
  calledMembers?: { id: string; name: string }[];
  tags?: TicketTag[];
  selectedTags?: string[];
}) {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"reply" | "note">("reply");
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [snippetOpen, setSnippetOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const participantsRef = useRef(participants);
  participantsRef.current = participants;
  const noteMode = canNote && (!canPost || mode === "note");
  const commandsEnabled =
    canClaim ||
    canManage ||
    canClose ||
    (canTag && tags.length > 0) ||
    snippets.length > 0;

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    if (closed) return;
    const timer = window.setInterval(() => router.refresh(), 15_000);
    return () => window.clearInterval(timer);
  }, [closed, router]);

  const pickerKind = picker?.kind ?? null;
  const pickerQuery = picker?.query ?? "";

  useEffect(() => {
    if (!pickerKind) return;
    let cancelled = false;

    async function load() {
      if (pickerKind === "user" && !pickerQuery) {
        const items: PickerItem[] = participantsRef.current.map((member) => ({
          id: member.id,
          name: member.name,
          username: member.username,
          avatar: member.avatar,
        }));
        if (!cancelled) {
          setPicker((prev) =>
            prev && prev.kind === "user"
              ? { ...prev, items, loading: false, error: null, active: 0 }
              : prev,
          );
        }
        return;
      }
      try {
        const url =
          pickerKind === "user"
            ? `/api/discord/members?q=${encodeURIComponent(pickerQuery)}`
            : `/api/discord/channels?q=${encodeURIComponent(pickerQuery)}`;
        const response = await fetch(url);
        const data = (await response.json().catch(() => ({}))) as
          | MembersResponse
          | ChannelsResponse;
        if (cancelled) return;
        if (!response.ok) {
          throw new Error(("error" in data && data.error) || "Could not load suggestions.");
        }
        const items: PickerItem[] =
          pickerKind === "user"
            ? ((data as MembersResponse).members ?? []).map((member) => ({
                id: member.id,
                name: member.name,
                username: member.username,
                avatar: member.avatar,
              }))
            : ((data as ChannelsResponse).channels ?? []).map((channel) => ({
                id: channel.id,
                name: channel.name,
              }));
        setPicker((prev) =>
          prev && prev.kind === pickerKind
            ? { ...prev, items, loading: false, error: null, active: 0 }
            : prev,
        );
      } catch (loadError) {
        if (cancelled) return;
        setPicker((prev) =>
          prev && prev.kind === pickerKind
            ? {
                ...prev,
                items: [],
                loading: false,
                error:
                  loadError instanceof Error
                    ? loadError.message
                    : "Could not load suggestions.",
              }
            : prev,
        );
      }
    }

    const timer = window.setTimeout(load, pickerQuery ? 180 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pickerKind, pickerQuery]);

  function insertSnippet(snippet: TicketSnippet) {
    const text = snippet.content.trim();
    if (!text) {
      setSnippetOpen(false);
      return;
    }
    const separator = content.trim() ? (content.endsWith("\n") ? "" : "\n") : "";
    const next = `${content}${separator}${text}`.slice(0, 2000);
    setContent(next);
    setSnippetOpen(false);
    window.requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(next.length, next.length);
    });
  }

  async function send() {
    if (!content.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const response = await fetch(`/api/tickets/${ticketId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, internal: noteMode }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Could not send the message.");
        return;
      }
      setContent("");
      setPicker(null);
      setCommandOpen(false);
      router.refresh();
    } catch {
      setError("Could not reach the dashboard. Try again.");
    } finally {
      setSending(false);
    }
  }

  function handleChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    const value = event.target.value;
    const caret = event.target.selectionStart ?? value.length;
    // A `/` at the start of a line opens the ticket command palette. The
    // slash token is removed so the command menu filters in its own input.
    if (commandsEnabled) {
      const before = value.slice(0, caret);
      const commandMatch = /(^|\n)\/([^\s]*)$/.exec(before);
      if (commandMatch) {
        const start = caret - commandMatch[2].length - 1;
        const next = value.slice(0, start) + value.slice(caret);
        setContent(next);
        setPicker(null);
        setCommandOpen(true);
        return;
      }
    }
    setContent(value);
    const detected = detectToken(value, caret);
    if (!detected) {
      setPicker(null);
      return;
    }
    setPicker({
      ...detected,
      items: [],
      active: 0,
      loading: true,
      error: null,
    });
  }

  function moveActive(delta: number) {
    setPicker((prev) => {
      if (!prev || prev.items.length === 0) return prev;
      const active = (prev.active + delta + prev.items.length) % prev.items.length;
      return { ...prev, active };
    });
  }

  function choose(item: PickerItem) {
    if (!picker) return;
    const caret = textareaRef.current?.selectionStart ?? content.length;
    const insertion = picker.kind === "user" ? `<@${item.id}> ` : `<#${item.id}> `;
    const next = content.slice(0, picker.start) + insertion + content.slice(caret);
    const nextCaret = picker.start + insertion.length;
    setContent(next);
    setPicker(null);
    window.requestAnimationFrame(() => {
      const element = textareaRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(nextCaret, nextCaret);
    });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (commandOpen) {
      if (event.key === "Escape") {
        event.preventDefault();
        setCommandOpen(false);
        window.requestAnimationFrame(() => textareaRef.current?.focus());
      } else if (event.key === "Enter") {
        // The command menu owns its own inputs; don't send the message behind it.
        event.preventDefault();
      }
      return;
    }
    if (picker) {
      if (event.key === "Escape") {
        event.preventDefault();
        setPicker(null);
        return;
      }
      if (picker.items.length > 0) {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          moveActive(1);
          return;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          moveActive(-1);
          return;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          event.preventDefault();
          choose(picker.items[picker.active] ?? picker.items[0]);
          return;
        }
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
        <div>
          <p className="text-xs font-medium text-white">Website conversation</p>
          <p className="mt-0.5 text-[11px] text-ink-500">
            The ticket opener chats in the private Discord thread. Staff replies here are relayed
            to that thread.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setRefreshing(true);
            router.refresh();
            window.setTimeout(() => setRefreshing(false), 600);
          }}
          className="btn-ghost h-8 px-2.5 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div
        ref={listRef}
        className="max-h-[520px] min-h-[240px] space-y-3 overflow-y-auto px-4 py-4"
      >
        {closeRequest && !closed && (
          <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-3">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-200">
              <BellRing className="h-3.5 w-3.5" />
              Close requested by {closeRequest.requestedByName}
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-5 text-amber-100/80">
              {closeRequest.reason}
            </p>
            <p className="mt-1 text-[10px] text-amber-200/60">
              The opener has Confirm close / Keep open buttons in the Discord thread.
            </p>
          </div>
        )}

        {messages.length === 0 ? (
          <p className="py-10 text-center text-xs text-ink-500">
            No messages yet. Write the first message below.
          </p>
        ) : (
          messages.map((message) => {
            if (message.event) {
              const appearance = eventAppearance(message.event.kind);
              const EventIcon = appearance.icon;
              return (
                <div key={message.id} className="flex justify-center py-1">
                  <div
                    className={`flex max-w-[95%] items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-5 ${appearance.className}`}
                  >
                    <EventIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="whitespace-pre-wrap break-words">{message.content}</p>
                      <time className="mt-0.5 block text-[10px] opacity-70" suppressHydrationWarning>
                        {formatTime(message.createdAt)}
                      </time>
                    </div>
                  </div>
                </div>
              );
            }
            if (message.internal) {
              return (
                <div
                  key={message.id}
                  className="rounded-lg border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-amber-300">
                    <Lock className="h-3 w-3" />
                    Internal note
                    <span className="normal-case tracking-normal text-ink-400">
                      · {message.authorName}
                    </span>
                    <time className="normal-case tracking-normal text-ink-600" suppressHydrationWarning>
                      {formatTime(message.createdAt)}
                    </time>
                  </div>
                  {message.content && (
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-6 text-amber-100/90">
                      {renderContent(message.content, mentionNames, channelNames)}
                    </p>
                  )}
                  {message.attachments.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {message.attachments.map((attachment) => (
                        <a
                          key={attachment.url}
                          href={attachment.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate text-[11px] text-amber-200 hover:underline"
                        >
                          📎 {attachment.name}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              );
            }
            return (
              <div key={message.id} className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={avatarFor(message)}
                  alt=""
                  className="mt-0.5 h-8 w-8 shrink-0 rounded-full border border-white/10 bg-ink-800"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-white">{message.authorName}</span>
                    {message.staff && (
                      <span className="badge border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
                        Staff
                      </span>
                    )}
                    {message.source === "web" && (
                      <span className="badge border-amber-400/20 bg-amber-400/10 text-amber-300">
                        Website
                      </span>
                    )}
                    <time
                      className="text-[10px] text-ink-600"
                      suppressHydrationWarning
                    >
                      {formatTime(message.createdAt)}
                    </time>
                  </div>
                  {message.content && (
                    <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-6 text-ink-200">
                      {renderContent(message.content, mentionNames, channelNames)}
                    </p>
                  )}
                  {message.attachments.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {message.attachments.map((attachment) => (
                        <a
                          key={attachment.url}
                          href={attachment.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate text-[11px] text-accent hover:underline"
                        >
                          📎 {attachment.name}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {canPost || canNote ? (
        <div className="border-t border-white/[0.07] p-3">
          {canNote && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              {canPost ? (
                <div className="segmented">
                  <button
                    type="button"
                    onClick={() => setMode("reply")}
                    className={`segmented-item ${!noteMode ? "segmented-item-active" : ""}`}
                  >
                    Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("note")}
                    className={`segmented-item ${noteMode ? "segmented-item-active" : ""}`}
                  >
                    <Lock className="h-3 w-3" /> Internal note
                  </button>
                </div>
              ) : (
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
                  <Lock className="h-3 w-3" /> Internal note
                </span>
              )}
              <span className="text-[10px] text-ink-500">
                {noteMode
                  ? "Staff only · kept in the dashboard and transcript"
                  : "Reply is relayed to the Discord thread"}
              </span>
            </div>
          )}
          {!canPost && canNote && lockedReason && (
            <p className="mb-2 text-[10px] text-ink-500">
              You cannot reply publicly, but you can leave an internal note.
            </p>
          )}
          <div className="relative">
            {commandOpen && (
              <button
                type="button"
                aria-label="Close commands"
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setCommandOpen(false)}
              />
            )}
            {commandOpen && (
              <TicketCommandMenu
                ticketId={ticketId}
                claimedBy={claimedBy}
                claimedByRank={claimedByRank}
                awaitingUser={awaitingUser}
                canClaim={canClaim}
                canManage={canManage}
                canClose={canClose}
                canRequestClose={canRequestClose}
                canCall={canCall}
                canTag={canTag}
                calledMembers={calledMembers}
                snippets={snippets}
                tags={tags}
                selectedTags={selectedTags}
                onClose={() => {
                  setCommandOpen(false);
                  window.requestAnimationFrame(() => textareaRef.current?.focus());
                }}
                onRefresh={() => router.refresh()}
                onInsertSnippet={insertSnippet}
              />
            )}
            {picker && (
              <div className="absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-lg border border-white/10 bg-ink-900 shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/[0.07] px-3 py-2">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-ink-500">
                    {picker.kind === "user" ? "Mention a member" : "Link a channel"}
                  </span>
                  {picker.loading && (
                    <Loader2 className="h-3 w-3 animate-spin text-ink-500" />
                  )}
                </div>
                <div className="max-h-56 overflow-y-auto p-1">
                  {picker.items.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(event) => {
                        event.preventDefault();
                        choose(item);
                      }}
                      onMouseEnter={() =>
                        setPicker((prev) =>
                          prev && prev.kind === picker.kind ? { ...prev, active: index } : prev,
                        )
                      }
                      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors ${
                        index === picker.active
                          ? "bg-white/[0.08] text-white"
                          : "text-ink-300 hover:bg-white/[0.05]"
                      }`}
                    >
                      {picker.kind === "user" ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={memberAvatar(item.id, item.avatar)}
                            alt=""
                            className="h-5 w-5 shrink-0 rounded-full border border-white/10"
                          />
                          <span className="truncate font-medium">{item.name}</span>
                          {item.username && item.username !== item.name && (
                            <span className="truncate text-[10px] text-ink-500">
                              @{item.username}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <Hash className="h-3.5 w-3.5 shrink-0 text-ink-500" />
                          <span className="truncate font-medium">{item.name}</span>
                        </>
                      )}
                    </button>
                  ))}
                  {!picker.loading && picker.items.length === 0 && !picker.error && (
                    <p className="px-2 py-3 text-center text-[11px] text-ink-500">
                      {picker.query
                        ? `No ${picker.kind === "user" ? "members" : "channels"} match “${picker.query}”.`
                        : picker.kind === "user"
                          ? "Start typing a name to search members."
                          : "No channels found."}
                    </p>
                  )}
                </div>
                {picker.error && (
                  <p className="border-t border-white/[0.07] px-3 py-2 text-[11px] text-red-300">
                    {picker.error}
                  </p>
                )}
                <p className="border-t border-white/[0.07] px-3 py-1.5 text-[10px] text-ink-600">
                  ↑↓ to move · Enter to insert · Esc to close
                </p>
              </div>
            )}
            <textarea
              ref={textareaRef}
              className={`textarea min-h-[84px] ${
                noteMode ? "border-amber-400/30 focus:border-amber-400/50" : ""
              }`}
              placeholder={
                noteMode
                  ? "Write a note for the staff team… This is never sent to Discord or shown to the opener."
                  : commandsEnabled
                    ? "Write a message… Type / for ticket commands, @ to mention someone and # to link a channel."
                    : "Write a message… Use @ to mention someone and # to link a channel. Enter to send, Shift+Enter for a new line."
              }
              value={content}
              maxLength={2000}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              onBlur={() => setPicker(null)}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {snippets.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    className="btn-ghost h-7 px-2 text-[11px]"
                    onClick={() => setSnippetOpen((open) => !open)}
                    aria-haspopup="true"
                    aria-expanded={snippetOpen}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Canned responses
                  </button>
                  {snippetOpen && (
                    <>
                      <button
                        type="button"
                        aria-label="Close canned responses"
                        className="fixed inset-0 z-10 cursor-default"
                        onClick={() => setSnippetOpen(false)}
                      />
                      <div className="absolute bottom-full left-0 z-20 mb-1 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-white/10 bg-ink-900 shadow-2xl">
                        <p className="border-b border-white/[0.07] px-3 py-2 text-[10px] font-medium uppercase tracking-wider text-ink-500">
                          Insert a canned response
                        </p>
                        <div className="max-h-64 overflow-y-auto p-1">
                          {snippets.map((snippet) => (
                            <button
                              key={snippet.id}
                              type="button"
                              onClick={() => insertSnippet(snippet)}
                              className="block w-full rounded px-2 py-2 text-left transition-colors hover:bg-white/[0.06]"
                            >
                              <span className="block truncate text-xs font-medium text-ink-200">
                                {snippet.label}
                              </span>
                              <span className="mt-0.5 block truncate text-[10px] text-ink-500">
                                {snippet.content.trim() || "Empty snippet"}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
              <span className="font-mono text-[10px] text-ink-600">{content.length}/2000</span>
            </div>
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || !content.trim()}
              className="btn-primary h-8 px-3 text-xs"
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : noteMode ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {noteMode ? "Add note" : "Send"}
            </button>
          </div>
          {error && <p className="mt-2 text-[11px] text-red-300">{error}</p>}
        </div>
      ) : (
        <p className="border-t border-white/[0.07] px-4 py-3 text-[11px] text-ink-500">
          {lockedReason ??
            (closed
              ? "This ticket is closed. The conversation is read-only."
              : "You cannot reply to this ticket.")}
        </p>
      )}
    </div>
  );
}
