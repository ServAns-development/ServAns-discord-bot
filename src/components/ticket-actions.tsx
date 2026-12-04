"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRightLeft,
  BellRing,
  Check,
  Hourglass,
  Loader2,
  Lock,
  Send,
  TrendingUp,
  Undo2,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";

type Panel = "call" | "transfer" | "escalate" | "close-request" | "close" | null;
type Busy =
  | "claim"
  | "close"
  | "unclaim"
  | "call"
  | "transfer"
  | "escalate"
  | "remove-call"
  | "awaiting"
  | "close-request"
  | null;

type MemberResult = {
  id: string;
  name: string;
  username: string;
  rank?: number;
};

type CalledMember = {
  id: string;
  name: string;
};

export function TicketActions({
  ticketId,
  status,
  claimedBy,
  claimedByName,
  claimedByRank = 0,
  awaitingUser = false,
  calledMembers = [],
  currentUserId,
  canClaim = true,
  canClose = true,
  canManage = false,
  canCall = true,
  canRequestClose = true,
}: {
  ticketId: string;
  status: "open" | "closed";
  claimedBy: string | null;
  claimedByName?: string | null;
  claimedByRank?: number;
  awaitingUser?: boolean;
  calledMembers?: CalledMember[];
  currentUserId: string;
  canClaim?: boolean;
  canClose?: boolean;
  canManage?: boolean;
  canCall?: boolean;
  canRequestClose?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<Busy>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [memberQuery, setMemberQuery] = useState("");
  const [memberResults, setMemberResults] = useState<MemberResult[]>([]);
  const [memberSearching, setMemberSearching] = useState(false);
  const [selectedMember, setSelectedMember] = useState<MemberResult | null>(null);

  useEffect(() => {
    if (panel !== "call" && panel !== "transfer" && panel !== "escalate") {
      return;
    }
    const query = memberQuery.trim();
    if (query.length < 1) {
      setMemberResults([]);
      setMemberSearching(false);
      return;
    }
    let cancelled = false;
    setMemberSearching(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/discord/members?q=${encodeURIComponent(query)}`);
        const data = (await response.json().catch(() => ({}))) as {
          members?: MemberResult[];
        };
        if (!cancelled) {
          setMemberResults(data.members ?? []);
        }
      } catch {
        if (!cancelled) {
          setMemberResults([]);
        }
      } finally {
        if (!cancelled) {
          setMemberSearching(false);
        }
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      setMemberSearching(false);
    };
  }, [memberQuery, panel]);

  const escalationTargets = memberResults.filter(
    (member) => (member.rank ?? 0) > claimedByRank,
  );

  if (status === "closed") {
    return null;
  }

  function resetPanels() {
    setPanel(null);
    setError(null);
    setReason("");
    setSelectedMember(null);
    setMemberQuery("");
    setMemberResults([]);
  }

  async function run(
    kind:
      | "claim"
      | "close"
      | "unclaim"
      | "call"
      | "transfer"
      | "escalate"
      | "remove-call"
      | "awaiting"
      | "close-request",
    body?: Record<string, unknown>,
  ) {
    setBusy(kind);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/tickets/${ticketId}/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        member?: { name: string };
      };
      if (!response.ok) {
        setError(data.error ?? "The action could not be completed.");
        return;
      }
      if (kind === "unclaim") {
        setNotice("Claim released. The ticket is unclaimed again.");
        setPanel(null);
      } else if (kind === "call") {
        setNotice(`${data.member?.name ?? "The member"} was added to the thread and pinged.`);
        resetPanels();
      } else if (kind === "transfer") {
        setNotice(`Ticket transferred to ${data.member?.name ?? "the selected member"}.`);
        resetPanels();
      } else if (kind === "escalate") {
        setNotice(`Ticket escalated to ${data.member?.name ?? "the selected staff member"}.`);
        resetPanels();
      } else if (kind === "remove-call") {
        setNotice(`${data.member?.name ?? "The helper"} was removed from the ticket.`);
      } else if (kind === "awaiting") {
        setNotice(awaitingUser ? "Ticket marked as active again." : "Ticket marked as awaiting user.");
        setPanel(null);
      } else if (kind === "close-request") {
        setNotice("Close request sent to the ticket opener.");
        resetPanels();
      } else {
        resetPanels();
      }
      router.refresh();
    } catch {
      setError("Could not reach the dashboard. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {canClaim && !claimedBy && (
          <button
            type="button"
            className="btn-primary"
            disabled={busy !== null}
            onClick={() => run("claim")}
          >
            {busy === "claim" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            Claim ticket
          </button>
        )}
        {claimedBy === currentUserId && (
          <span className="badge border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
            <Check className="h-3 w-3" /> Assigned to you
          </span>
        )}
        {canManage && claimedBy && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy !== null}
            onClick={() => {
              setNotice(null);
              setError(null);
              setPanel(panel === "transfer" ? null : "transfer");
            }}
          >
            <ArrowRightLeft className="h-4 w-4" />
            Transfer
          </button>
        )}
        {canManage && claimedBy && claimedByRank < 4 && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy !== null}
            onClick={() => {
              setNotice(null);
              setError(null);
              setPanel(panel === "escalate" ? null : "escalate");
            }}
          >
            <TrendingUp className="h-4 w-4" />
            Escalate
          </button>
        )}
        {canManage && claimedBy && (
          <button
            type="button"
            className={
              awaitingUser
                ? "btn-secondary border-amber-400/30 bg-amber-400/10 text-amber-200"
                : "btn-secondary"
            }
            disabled={busy !== null}
            onClick={() => {
              setPanel(null);
              void run("awaiting", { awaiting: !awaitingUser });
            }}
          >
            {busy === "awaiting" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Hourglass className="h-4 w-4" />
            )}
            {awaitingUser ? "Mark active" : "Awaiting user"}
          </button>
        )}
        {canManage && claimedBy && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy !== null}
            onClick={() => {
              setPanel(null);
              void run("unclaim");
            }}
          >
            {busy === "unclaim" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Undo2 className="h-4 w-4" />
            )}
            Release claim
          </button>
        )}
        {canManage && canCall && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy !== null}
            onClick={() => {
              setNotice(null);
              setError(null);
              setPanel(panel === "call" ? null : "call");
            }}
          >
            <UserPlus className="h-4 w-4" />
            Call for help
          </button>
        )}
        {canManage && canRequestClose && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy !== null}
            onClick={() => {
              setNotice(null);
              setError(null);
              setPanel(panel === "close-request" ? null : "close-request");
            }}
          >
            <BellRing className="h-4 w-4" />
            Request close
          </button>
        )}
        {canClose && (
          <button
            type="button"
            className="btn-danger"
            disabled={busy !== null}
            onClick={() => {
              setNotice(null);
              setError(null);
              setPanel(panel === "close" ? null : "close");
            }}
          >
            <Lock className="h-4 w-4" /> Close ticket
          </button>
        )}
      </div>

      {panel === "escalate" && (
        <div className="rounded-lg border border-red-400/20 bg-red-400/[0.05] p-3">
          <p className="text-xs font-medium text-white">Escalate this ticket</p>
          <p className="mt-1 text-[11px] leading-5 text-ink-500">
            Hand the ticket to a higher-ranked staff member. They become the new claimer and are
            added to the private Discord thread.
          </p>
          <input
            className="input mt-3 h-9"
            placeholder="Search higher-ranked staff…"
            value={memberQuery}
            onChange={(event) => {
              setMemberQuery(event.target.value);
              setSelectedMember(null);
            }}
            autoFocus
          />
          {memberSearching && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-500">
              <Loader2 className="h-3 w-3 animate-spin" /> Searching…
            </p>
          )}
          {!memberSearching && memberQuery.trim() && escalationTargets.length === 0 && (
            <p className="mt-2 text-[11px] text-ink-500">
              No higher-ranked staff matched that search.
            </p>
          )}
          {escalationTargets.length > 0 && (
            <div className="mt-2 max-h-44 overflow-y-auto rounded-md border border-white/10 bg-ink-900">
              {escalationTargets.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setSelectedMember(member)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-white/[0.06] ${
                    selectedMember?.id === member.id ? "bg-accent/10 text-white" : "text-ink-200"
                  }`}
                >
                  <span className="truncate">{member.name}</span>
                  <span className="font-mono text-[10px] text-ink-500">
                    @{member.username}
                  </span>
                </button>
              ))}
            </div>
          )}
          {selectedMember && escalationTargets.some((entry) => entry.id === selectedMember.id) && (
            <>
              <textarea
                className="input mt-3 min-h-[64px] resize-y py-2"
                placeholder="Reason for escalating (optional, shown in the thread)"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-ink-400">
                  Escalate to <span className="text-white">{selectedMember.name}</span>
                </span>
                <button
                  type="button"
                  className="btn-primary h-8 px-3 text-xs"
                  disabled={busy !== null}
                  onClick={() => run("escalate", { userId: selectedMember.id, reason })}
                >
                  {busy === "escalate" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <TrendingUp className="h-3.5 w-3.5" />
                  )}
                  Escalate ticket
                </button>
                <button
                  type="button"
                  className="btn-ghost h-8 px-3 text-xs"
                  disabled={busy !== null}
                  onClick={() => setSelectedMember(null)}
                >
                  Clear
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {panel === "transfer" && (
        <div className="rounded-lg border border-accent/20 bg-accent/[0.05] p-3">
          <p className="text-xs font-medium text-white">Transfer this ticket</p>
          <p className="mt-1 text-[11px] leading-5 text-ink-500">
            Pick another staff member to take over. They are added to the private Discord thread,
            the previous claimer is removed, and the ticket is assigned to them.
          </p>
          <input
            className="input mt-3 h-9"
            placeholder="Search staff by name…"
            value={memberQuery}
            onChange={(event) => {
              setMemberQuery(event.target.value);
              setSelectedMember(null);
            }}
            autoFocus
          />
          {memberSearching && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-500">
              <Loader2 className="h-3 w-3 animate-spin" /> Searching…
            </p>
          )}
          {!memberSearching && memberQuery.trim() && memberResults.length === 0 && (
            <p className="mt-2 text-[11px] text-ink-500">No members matched that search.</p>
          )}
          {memberResults.length > 0 && (
            <div className="mt-2 max-h-44 overflow-y-auto rounded-md border border-white/10 bg-ink-900">
              {memberResults.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setSelectedMember(member)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-white/[0.06] ${
                    selectedMember?.id === member.id ? "bg-accent/10 text-white" : "text-ink-200"
                  }`}
                >
                  <span className="truncate">{member.name}</span>
                  <span className="font-mono text-[10px] text-ink-500">@{member.username}</span>
                </button>
              ))}
            </div>
          )}
          {selectedMember && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-ink-400">
                Transfer to <span className="text-white">{selectedMember.name}</span>
              </span>
              <button
                type="button"
                className="btn-primary h-8 px-3 text-xs"
                disabled={busy !== null}
                onClick={() => run("transfer", { userId: selectedMember.id })}
              >
                {busy === "transfer" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                )}
                Transfer ticket
              </button>
              <button
                type="button"
                className="btn-ghost h-8 px-3 text-xs"
                disabled={busy !== null}
                onClick={() => setSelectedMember(null)}
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {panel === "call" && (
        <div className="rounded-lg border border-white/10 bg-ink-850/60 p-3">
          <p className="text-xs font-medium text-white">Call someone into the ticket</p>
          <p className="mt-1 text-[11px] leading-5 text-ink-500">
            They are added to the private Discord thread and pinged. Pick a higher-ranked staff
            member when you need help.
          </p>
          {calledMembers.length > 0 && (
            <div className="mt-3 space-y-1 rounded-md border border-white/10 bg-ink-900/60 p-2">
              <p className="px-1 text-[10px] font-medium uppercase tracking-wider text-ink-500">
                Currently called in
              </p>
              {calledMembers.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-2 rounded px-1 py-1"
                >
                  <span className="truncate text-xs text-ink-200">{member.name}</span>
                  <button
                    type="button"
                    className="btn-ghost h-7 px-2 text-[11px] text-red-300 hover:text-red-200"
                    disabled={busy !== null}
                    onClick={() => run("remove-call", { userId: member.id })}
                  >
                    {busy === "remove-call" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserMinus className="h-3.5 w-3.5" />
                    )}
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
          <input
            className="input mt-3 h-9"
            placeholder="Search members by name…"
            value={memberQuery}
            onChange={(event) => {
              setMemberQuery(event.target.value);
              setSelectedMember(null);
            }}
            autoFocus
          />
          {memberSearching && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-500">
              <Loader2 className="h-3 w-3 animate-spin" /> Searching…
            </p>
          )}
          {!memberSearching && memberQuery.trim() && memberResults.length === 0 && (
            <p className="mt-2 text-[11px] text-ink-500">No members matched that search.</p>
          )}
          {memberResults.length > 0 && (
            <div className="mt-2 max-h-44 overflow-y-auto rounded-md border border-white/10 bg-ink-900">
              {memberResults.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setSelectedMember(member)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-white/[0.06] ${
                    selectedMember?.id === member.id ? "bg-accent/10 text-white" : "text-ink-200"
                  }`}
                >
                  <span className="truncate">{member.name}</span>
                  <span className="font-mono text-[10px] text-ink-500">@{member.username}</span>
                </button>
              ))}
            </div>
          )}
          {selectedMember && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-ink-400">
                Selected <span className="text-white">{selectedMember.name}</span>
              </span>
              <button
                type="button"
                className="btn-primary h-8 px-3 text-xs"
                disabled={busy !== null}
                onClick={() => run("call", { userId: selectedMember.id })}
              >
                {busy === "call" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
                Add and ping
              </button>
              <button
                type="button"
                className="btn-ghost h-8 px-3 text-xs"
                disabled={busy !== null}
                onClick={() => setSelectedMember(null)}
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {panel === "close-request" && (
        <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3">
          <p className="text-xs font-medium text-white">Send a close request</p>
          <p className="mt-1 text-[11px] leading-5 text-ink-500">
            The ticket opener gets a container in the thread with the reason and a Confirm/Keep
            open button. The ticket is not closed until they confirm.
          </p>
          <textarea
            className="input mt-3 min-h-[72px] resize-y py-2"
            placeholder="Reason for closing (shown to the opener)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary h-8 px-3 text-xs"
              disabled={busy !== null || !reason.trim()}
              onClick={() => run("close-request", { reason })}
            >
              {busy === "close-request" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Send close request
            </button>
            <button
              type="button"
              className="btn-ghost h-8 px-3 text-xs"
              disabled={busy !== null}
              onClick={resetPanels}
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
        </div>
      )}

      {panel === "close" && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/[0.05] p-3">
          <p className="text-xs leading-5 text-red-200/90">
            Closing saves an HTML transcript and deletes the private Discord thread. This cannot be
            undone.
          </p>
          <input
            className="input mt-3 h-9"
            placeholder="Reason (optional, kept on the transcript)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={300}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-danger h-8 px-3 text-xs"
              disabled={busy !== null}
              onClick={() => run("close", { reason })}
            >
              {busy === "close" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              Close and save transcript
            </button>
            <button
              type="button"
              className="btn-ghost h-8 px-3 text-xs"
              disabled={busy !== null}
              onClick={resetPanels}
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
        </div>
      )}

      {notice && (
        <p className="rounded-md border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </p>
      )}
      {claimedBy && claimedByName && claimedBy !== currentUserId && panel === null && (
        <p className="text-[11px] text-ink-500">
          Claimed by <span className="text-ink-300">{claimedByName}</span>.
        </p>
      )}
    </div>
  );
}
