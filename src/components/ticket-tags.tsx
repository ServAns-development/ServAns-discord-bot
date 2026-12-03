"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, Loader2, Pencil, Tags, X } from "lucide-react";
import type { TicketTag } from "@shared/types";

const MAX_TICKET_TAGS = 8;

function chipStyle(color: string): React.CSSProperties {
  return {
    backgroundColor: `${color}22`,
    borderColor: `${color}55`,
    color,
  };
}

export function TicketTags({
  ticketId,
  tags,
  selected,
  canEdit,
}: {
  ticketId: string;
  tags: TicketTag[];
  selected: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(selected);
  const [draft, setDraft] = useState(selected);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedKey = selected.join("|");
  useEffect(() => {
    setCurrent(selected);
    setDraft(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  const tagById = new Map(tags.map((tag) => [tag.id, tag]));
  const selectedTags = current
    .map((id) => tagById.get(id))
    .filter((tag): tag is TicketTag => Boolean(tag));

  function toggle(id: string) {
    if (draft.includes(id)) {
      setError(null);
      setDraft((prev) => prev.filter((entry) => entry !== id));
      return;
    }
    if (draft.length >= MAX_TICKET_TAGS) {
      setError(`You can attach up to ${MAX_TICKET_TAGS} tags to one ticket.`);
      return;
    }
    setError(null);
    setDraft((prev) => [...prev, id]);
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/tickets/${ticketId}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tagIds: draft }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Could not save the tags.");
        return;
      }
      setCurrent(draft);
      setEditing(false);
      router.refresh();
    } catch {
      setError("Could not reach the dashboard. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-white">
          <Tags className="h-3.5 w-3.5 text-ink-400" /> Tags
        </p>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={() => {
              setDraft(current);
              setError(null);
              setEditing(true);
            }}
            className="btn-ghost h-7 px-2 text-[11px]"
          >
            <Pencil className="h-3 w-3" /> Edit
          </button>
        )}
      </div>

      {!editing && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {selectedTags.length === 0 ? (
            <span className="text-[11px] text-ink-500">No tags yet.</span>
          ) : (
            selectedTags.map((tag) => (
              <span
                key={tag.id}
                className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
                style={chipStyle(tag.color)}
              >
                {tag.label}
              </span>
            ))
          )}
        </div>
      )}

      {editing && (
        <div className="mt-3 space-y-2">
          {tags.length === 0 ? (
            <p className="text-[11px] leading-5 text-ink-500">
              No tags are configured. Add them in the Config manager under Tags.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const active = draft.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggle(tag.id)}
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
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving || tags.length === 0}
              className="btn-primary h-7 px-2.5 text-[11px]"
            >
              {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
              Save tags
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setDraft(current);
                setError(null);
              }}
              disabled={saving}
              className="btn-ghost h-7 px-2.5 text-[11px]"
            >
              <X className="h-3 w-3" /> Cancel
            </button>
            <span className="ml-auto font-mono text-[10px] text-ink-600">
              {draft.length}/{MAX_TICKET_TAGS} selected
            </span>
          </div>
        </div>
      )}

      {error && <p className="mt-2 text-[11px] text-red-300">{error}</p>}
    </div>
  );
}
