"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRightLeft,
  BellRing,
  BookOpen,
  Check,
  Hourglass,
  Loader2,
  Lock,
  Search,
  Tags,
  TrendingUp,
  Undo2,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import type { TicketSnippet, TicketTag } from "@shared/types";

export type TicketCommandId =
  | "claim"
  | "unclaim"
  | "transfer"
  | "escalate"
  | "awaiting"
  | "add"
  | "remove"
  | "close-request"
  | "close"
  | "snippet"
  | "tag";

type CommandDef = {
  id: TicketCommandId;
  name: string;
  label: string;
  description: string;
  icon: typeof Check;
  keywords: string;
};

type Member = {
  id: string;
  name: string;
  username?: string;
  avatar?: string | null;
  rank?: number;
};

type Stage = "list" | "member" | "reason" | "remove" | "snippet" | "tag";

const MAX_TICKET_TAGS = 8;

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

function chipStyle(color: string): React.CSSProperties {
  return {
    backgroundColor: `${color}22`,
    borderColor: `${color}55`,
    color,
  };
}

export function TicketCommandMenu({
  ticketId,
  claimedBy,
  claimedByRank,
  awaitingUser,
  canClaim,
  canManage,
  canClose,
  canRequestClose,
  canCall,
  canTag,
  calledMembers,
  snippets,
  tags,
  selectedTags,
  onClose,
  onRefresh,
  onInsertSnippet,
}: {
  ticketId: string;
  claimedBy: string | null;
  claimedByRank: number;
  awaitingUser: boolean;
  canClaim: boolean;
  canManage: boolean;
  canClose: boolean;
  canRequestClose: boolean;
  canCall: boolean;
  canTag: boolean;
  calledMembers: { id: string; name: string }[];
  snippets: TicketSnippet[];
  tags: TicketTag[];
  selectedTags: string[];
  onClose: () => void;
  onRefresh: () => void;
  onInsertSnippet: (snippet: TicketSnippet) => void;
}) {
  const [stage, setStage] = useState<Stage>("list");
  const [command, setCommand] = useState<TicketCommandId | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [memberLoading, setMemberLoading] = useState(false);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [reason, setReason] = useState("");
  const [draftTags, setDraftTags] = useState<string[]>(selectedTags);

  const commands = useMemo(() => {
    const list: CommandDef[] = [];
    if (canClaim && !claimedBy) {
      list.push({
        id: "claim",
        name: "claim",
        label: "Claim ticket",
        description: "Assign this ticket to you",
        icon: Check,
        keywords: "claim assign take",
      });
    }
    if (canManage && claimedBy) {
      list.push(
        {
          id: "unclaim",
          name: "unclaim",
          label: "Release claim",
          description: "Put this ticket back in the unclaimed queue",
          icon: Undo2,
          keywords: "unclaim release drop",
        },
        {
          id: "transfer",
          name: "transfer",
          label: "Transfer ticket",
          description: "Hand it to another staff member",
          icon: ArrowRightLeft,
          keywords: "transfer reassign hand over",
        },
        {
          id: "escalate",
          name: "escalate",
          label: "Escalate ticket",
          description: "Hand it to a higher-ranked staff member",
          icon: TrendingUp,
          keywords: "escalate escalate up higher rank",
        },
        {
          id: "awaiting",
          name: "awaiting",
          label: awaitingUser ? "Mark as active" : "Mark awaiting user",
          description: awaitingUser
            ? "The team is handling this again"
            : "Wait for a reply from the ticket opener",
          icon: Hourglass,
          keywords: "awaiting waiting user active pending",
        },
      );
    }
    if (canManage && canCall) {
      list.push({
        id: "add",
        name: "add",
        label: "Add someone",
        description: "Call a member into the private thread",
        icon: UserPlus,
        keywords: "add call invite helper summon",
      });
    }
    if (canManage && calledMembers.length > 0) {
      list.push({
        id: "remove",
        name: "remove",
        label: "Remove someone",
        description: "Remove a called-in helper from the ticket",
        icon: UserMinus,
        keywords: "remove call helper uninvite",
      });
    }
    if (canManage && canRequestClose) {
      list.push({
        id: "close-request",
        name: "close-request",
        label: "Request close",
        description: "Ask the opener to confirm closing the ticket",
        icon: BellRing,
        keywords: "close request confirm ask",
      });
    }
    if (canClose) {
      list.push({
        id: "close",
        name: "close",
        label: "Close ticket",
        description: "Save the transcript and delete the thread",
        icon: Lock,
        keywords: "close finish resolve end",
      });
    }
    if (snippets.length > 0) {
      list.push({
        id: "snippet",
        name: "snippet",
        label: "Insert canned response",
        description: "Add a saved snippet to your reply",
        icon: BookOpen,
        keywords: "snippet canned response saved reply template",
      });
    }
    if (canTag && tags.length > 0) {
      list.push({
        id: "tag",
        name: "tag",
        label: "Edit tags",
        description: "Add or remove tags on this ticket",
        icon: Tags,
        keywords: "tag label category",
      });
    }
    return list;
  }, [
    awaitingUser,
    canCall,
    canClaim,
    canClose,
    canManage,
    canRequestClose,
    canTag,
    calledMembers.length,
    claimedBy,
    snippets.length,
    tags.length,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((entry) =>
      `${entry.name} ${entry.label} ${entry.description} ${entry.keywords}`
        .toLowerCase()
        .includes(q),
    );
  }, [commands, query]);

  const memberResults = useMemo(() => {
    if (command !== "escalate") return members;
    return members.filter((member) => (member.rank ?? 0) > claimedByRank);
  }, [command, claimedByRank, members]);

  const snippetResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return snippets;
    return snippets.filter((snippet) =>
      `${snippet.label} ${snippet.content}`.toLowerCase().includes(q),
    );
  }, [query, snippets]);

  // Clamp the highlighted row whenever the visible list shrinks.
  const activeIndex = Math.min(active, Math.max(0, filtered.length - 1));
  const memberIndex = Math.min(active, Math.max(0, memberResults.length - 1));
  const snippetIndex = Math.min(active, Math.max(0, snippetResults.length - 1));

  useEffect(() => {
    setActive(0);
  }, [query, stage]);

  useEffect(() => {
    if (stage !== "member") return;
    const q = query.trim();
    if (!q) {
      setMembers([]);
      setMemberLoading(false);
      return;
    }
    let cancelled = false;
    setMemberLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/discord/members?q=${encodeURIComponent(q)}`);
        const data = (await response.json().catch(() => ({}))) as { members?: Member[] };
        if (!cancelled) {
          setMembers(data.members ?? []);
        }
      } catch {
        if (!cancelled) {
          setMembers([]);
        }
      } finally {
        if (!cancelled) {
          setMemberLoading(false);
        }
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, stage]);

  function backToList() {
    setStage("list");
    setCommand(null);
    setQuery("");
    setActive(0);
    setSelectedMember(null);
    setReason("");
    setError(null);
  }

  async function execute(action: string, body?: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/tickets/${ticketId}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "The action could not be completed.");
        return;
      }
      onRefresh();
      onClose();
    } catch {
      setError("Could not reach the dashboard. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function saveTags() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/tickets/${ticketId}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tagIds: draftTags }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Could not save the tags.");
        return;
      }
      onRefresh();
      onClose();
    } catch {
      setError("Could not reach the dashboard. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function start(id: TicketCommandId) {
    setCommand(id);
    setError(null);
    setQuery("");
    setActive(0);
    setSelectedMember(null);
    setReason("");
    if (id === "claim" || id === "unclaim") {
      void execute(id);
      return;
    }
    if (id === "awaiting") {
      void execute("awaiting", { awaiting: !awaitingUser });
      return;
    }
    if (id === "transfer" || id === "escalate" || id === "add") {
      setStage("member");
      return;
    }
    if (id === "remove") {
      setStage("remove");
      return;
    }
    if (id === "close" || id === "close-request") {
      setStage("reason");
      return;
    }
    if (id === "snippet") {
      setStage("snippet");
      return;
    }
    setDraftTags(selectedTags);
    setStage("tag");
  }

  function pickMember(member: Member) {
    setSelectedMember(member);
    if (command === "escalate") {
      setStage("reason");
      return;
    }
    if (command === "transfer") {
      void execute("transfer", { userId: member.id });
      return;
    }
    if (command === "add") {
      void execute("call", { userId: member.id });
    }
  }

  function toggleTag(id: string) {
    if (draftTags.includes(id)) {
      setError(null);
      setDraftTags((prev) => prev.filter((entry) => entry !== id));
      return;
    }
    if (draftTags.length >= MAX_TICKET_TAGS) {
      setError(`You can attach up to ${MAX_TICKET_TAGS} tags to one ticket.`);
      return;
    }
    setError(null);
    setDraftTags((prev) => [...prev, id]);
  }

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (stage === "list") {
        onClose();
      } else {
        backToList();
      }
      return;
    }
    if (event.key === "Backspace" && !query && stage !== "list") {
      event.preventDefault();
      backToList();
      return;
    }

    if (stage === "list") {
      if (filtered.length === 0) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((prev) => (prev + 1) % filtered.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((prev) => (prev - 1 + filtered.length) % filtered.length);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const entry = filtered[activeIndex];
        if (entry) start(entry.id);
      }
      return;
    }

    if (stage === "member") {
      if (memberResults.length === 0) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((prev) => (prev + 1) % memberResults.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((prev) => (prev - 1 + memberResults.length) % memberResults.length);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const member = memberResults[memberIndex];
        if (member) pickMember(member);
      }
      return;
    }

    if (stage === "snippet") {
      if (snippetResults.length === 0) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((prev) => (prev + 1) % snippetResults.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((prev) => (prev - 1 + snippetResults.length) % snippetResults.length);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const snippet = snippetResults[snippetIndex];
        if (snippet) {
          onInsertSnippet(snippet);
          onClose();
        }
      }
    }
  }

  const heading =
    stage === "member"
      ? command === "escalate"
        ? "Escalate to a higher-ranked staff member"
        : command === "add"
          ? "Add someone to the ticket"
          : "Transfer to a staff member"
      : stage === "reason"
        ? command === "close"
          ? "Close this ticket"
          : "Request a close"
        : stage === "remove"
          ? "Remove a called-in helper"
          : stage === "snippet"
            ? "Insert a canned response"
            : stage === "tag"
              ? "Edit ticket tags"
              : "Ticket commands";

  return (
    <div className="absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-lg border border-white/10 bg-ink-900 shadow-2xl">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2">
        <span className="truncate text-[10px] font-medium uppercase tracking-wider text-ink-500">
          {heading}
        </span>
        <div className="flex items-center gap-2">
          {busy && <Loader2 className="h-3 w-3 animate-spin text-ink-500" />}
          {stage !== "list" && !busy && (
            <button
              type="button"
              onClick={backToList}
              className="text-[10px] text-ink-500 transition-colors hover:text-white"
            >
              Back
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="grid h-6 w-6 place-items-center rounded text-ink-500 transition-colors hover:bg-white/5 hover:text-white"
            aria-label="Close commands"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {stage === "list" && (
        <>
          <div className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-ink-500" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onSearchKeyDown}
              placeholder="Search commands…"
              className="w-full bg-transparent text-xs text-white outline-none placeholder:text-ink-600"
              aria-label="Search commands"
            />
          </div>
          <div className="max-h-64 overflow-y-auto p-1">
            {filtered.map((entry, index) => {
              const Icon = entry.icon;
              return (
                <button
                  key={entry.id}
                  type="button"
                  disabled={busy}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => start(entry.id)}
                  onMouseEnter={() => setActive(index)}
                  className={`flex w-full items-start gap-2.5 rounded px-2 py-2 text-left transition-colors disabled:opacity-60 ${
                    index === activeIndex
                      ? "bg-white/[0.08] text-white"
                      : "text-ink-300 hover:bg-white/[0.05]"
                  }`}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">{entry.label}</span>
                      <span className="font-mono text-[10px] text-ink-600">/{entry.name}</span>
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-5 text-ink-500">
                      {entry.description}
                    </span>
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="px-3 py-6 text-center text-[11px] text-ink-500">
                {commands.length === 0
                  ? "No commands are available for you on this ticket."
                  : `No commands match “${query}”.`}
              </p>
            )}
          </div>
        </>
      )}

      {stage === "member" && (
        <>
          <div className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-ink-500" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onSearchKeyDown}
              placeholder="Search members by name…"
              className="w-full bg-transparent text-xs text-white outline-none placeholder:text-ink-600"
              aria-label="Search members"
            />
            {memberLoading && <Loader2 className="h-3 w-3 animate-spin text-ink-500" />}
          </div>
          <div className="max-h-64 overflow-y-auto p-1">
            {memberResults.map((member, index) => (
              <button
                key={member.id}
                type="button"
                disabled={busy}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pickMember(member)}
                onMouseEnter={() => setActive(index)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors disabled:opacity-60 ${
                  index === memberIndex
                    ? "bg-white/[0.08] text-white"
                    : "text-ink-300 hover:bg-white/[0.05]"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={memberAvatar(member.id, member.avatar)}
                  alt=""
                  className="h-5 w-5 shrink-0 rounded-full border border-white/10"
                />
                <span className="truncate font-medium">{member.name}</span>
                {member.username && member.username !== member.name && (
                  <span className="truncate text-[10px] text-ink-500">@{member.username}</span>
                )}
                {typeof member.rank === "number" && member.rank > 0 && (
                  <span className="ml-auto font-mono text-[9px] uppercase tracking-wider text-ink-600">
                    rank {member.rank}
                  </span>
                )}
              </button>
            ))}
            {!memberLoading && query.trim() && memberResults.length === 0 && (
              <p className="px-2 py-4 text-center text-[11px] text-ink-500">
                {command === "escalate"
                  ? "No higher-ranked staff matched that search."
                  : "No members matched that search."}
              </p>
            )}
            {!query.trim() && (
              <p className="px-2 py-4 text-center text-[11px] text-ink-500">
                Start typing a name to search members.
              </p>
            )}
          </div>
        </>
      )}

      {stage === "reason" && (
        <div className="p-3">
          {command === "escalate" && selectedMember && (
            <p className="mb-2 text-[11px] text-ink-400">
              Escalating to <span className="text-white">{selectedMember.name}</span>
            </p>
          )}
          <textarea
            autoFocus
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            placeholder={
              command === "close"
                ? "Reason (optional, kept on the transcript)"
                : command === "escalate"
                  ? "Reason for escalating (optional, shown in the thread)"
                  : "Reason for closing (shown to the opener)"
            }
            className="input min-h-[72px] resize-y py-2"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                backToList();
              }
            }}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={
                busy ||
                (command === "close-request" && !reason.trim()) ||
                (command === "escalate" && !selectedMember)
              }
              className={command === "close" ? "btn-danger h-8 px-3 text-xs" : "btn-primary h-8 px-3 text-xs"}
              onClick={() => {
                if (command === "close") {
                  void execute("close", { reason });
                } else if (command === "close-request") {
                  void execute("close-request", { reason });
                } else if (command === "escalate" && selectedMember) {
                  void execute("escalate", { userId: selectedMember.id, reason });
                }
              }}
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : command === "close" ? (
                <Lock className="h-3.5 w-3.5" />
              ) : command === "escalate" ? (
                <TrendingUp className="h-3.5 w-3.5" />
              ) : (
                <BellRing className="h-3.5 w-3.5" />
              )}
              {command === "close"
                ? "Close and save transcript"
                : command === "escalate"
                  ? "Escalate ticket"
                  : "Send close request"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={backToList}
              className="btn-ghost h-8 px-3 text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {stage === "remove" && (
        <div className="max-h-64 overflow-y-auto p-1">
          {calledMembers.map((member) => (
            <button
              key={member.id}
              type="button"
              disabled={busy}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void execute("remove-call", { userId: member.id })}
              className="flex w-full items-center justify-between gap-2 rounded px-2 py-2 text-left text-xs text-ink-300 transition-colors hover:bg-white/[0.06] disabled:opacity-50"
            >
              <span className="truncate">{member.name}</span>
              <span className="flex items-center gap-1 text-[10px] text-red-300">
                <UserMinus className="h-3 w-3" /> Remove
              </span>
            </button>
          ))}
          {calledMembers.length === 0 && (
            <p className="px-2 py-4 text-center text-[11px] text-ink-500">
              Nobody has been called into this ticket.
            </p>
          )}
        </div>
      )}

      {stage === "snippet" && (
        <>
          <div className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-ink-500" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onSearchKeyDown}
              placeholder="Search snippets…"
              className="w-full bg-transparent text-xs text-white outline-none placeholder:text-ink-600"
              aria-label="Search snippets"
            />
          </div>
          <div className="max-h-64 overflow-y-auto p-1">
            {snippetResults.map((snippet, index) => (
              <button
                key={snippet.id}
                type="button"
                disabled={busy}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onInsertSnippet(snippet);
                  onClose();
                }}
                onMouseEnter={() => setActive(index)}
                className={`block w-full rounded px-2 py-2 text-left transition-colors disabled:opacity-60 ${
                  index === snippetIndex
                    ? "bg-white/[0.08]"
                    : "hover:bg-white/[0.05]"
                }`}
              >
                <span className="block truncate text-xs font-medium text-ink-200">
                  {snippet.label}
                </span>
                <span className="mt-0.5 block truncate text-[10px] text-ink-500">
                  {snippet.content.trim() || "Empty snippet"}
                </span>
              </button>
            ))}
            {snippetResults.length === 0 && (
              <p className="px-2 py-4 text-center text-[11px] text-ink-500">
                No snippets match that search.
              </p>
            )}
          </div>
        </>
      )}

      {stage === "tag" && (
        <div className="p-3">
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => {
              const active = draftTags.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggleTag(tag.id)}
                  className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition-opacity ${
                    active ? "" : "opacity-40 hover:opacity-70"
                  }`}
                  style={chipStyle(tag.color)}
                >
                  {active && <Check className="h-2.5 w-2.5" />}
                  {tag.label}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveTags()}
              className="btn-primary h-8 px-3 text-xs"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Save tags
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={backToList}
              className="btn-ghost h-8 px-3 text-xs"
            >
              Cancel
            </button>
            <span className="ml-auto font-mono text-[10px] text-ink-600">
              {draftTags.length}/{MAX_TICKET_TAGS}
            </span>
          </div>
        </div>
      )}

      {error && (
        <p className="border-t border-red-500/20 bg-red-500/[0.08] px-3 py-2 text-[11px] text-red-300">
          {error}
        </p>
      )}
      {stage === "list" && (
        <p className="border-t border-white/[0.07] px-3 py-1.5 text-[10px] text-ink-600">
          Type to filter · ↑↓ to move · Enter to run · Esc to close
        </p>
      )}
    </div>
  );
}
