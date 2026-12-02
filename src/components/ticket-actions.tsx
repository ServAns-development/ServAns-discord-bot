"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Loader2, Lock, X } from "lucide-react";

export function TicketActions({
  ticketId,
  status,
  claimedBy,
  currentUserId,
  canClaim = true,
  canClose = true,
}: {
  ticketId: string;
  status: "open" | "closed";
  claimedBy: string | null;
  currentUserId: string;
  canClaim?: boolean;
  canClose?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"claim" | "close" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (status === "closed") {
    return null;
  }

  async function run(kind: "claim" | "close") {
    setBusy(kind);
    setError(null);
    try {
      const response = await fetch(`/api/tickets/${ticketId}/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: kind === "close" ? JSON.stringify({ reason }) : undefined,
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "The action could not be completed.");
        return;
      }
      setConfirming(false);
      setReason("");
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
        {canClaim && claimedBy === currentUserId && (
          <span className="badge border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
            <Check className="h-3 w-3" /> Assigned to you
          </span>
        )}
        {!confirming && canClose && (
          <button
            type="button"
            className="btn-danger"
            disabled={busy !== null}
            onClick={() => setConfirming(true)}
          >
            <Lock className="h-4 w-4" /> Close ticket
          </button>
        )}
      </div>

      {confirming && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/[0.05] p-3">
          <p className="text-xs leading-5 text-red-200/90">
            Closing saves an HTML transcript and deletes the private Discord thread. This cannot be undone.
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
              onClick={() => run("close")}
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
              onClick={() => setConfirming(false)}
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
