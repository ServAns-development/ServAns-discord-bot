"use client";

import { Plus, Tags, Trash2 } from "lucide-react";
import type { BotConfig, TicketTag } from "@shared/types";
import { Field } from "./fields";

const TAG_COLORS = ["#3291ff", "#23a55a", "#f0b232", "#ed4245", "#eb459e", "#9b59b6"];

function uniqueId(config: BotConfig, base: string): string {
  const used = new Set(config.tickets.tags.map((tag) => tag.id));
  let candidate =
    base
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 36) || "tag";
  let index = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${index}`.slice(0, 40);
    index += 1;
  }
  return candidate;
}

export function TagsEditor({
  config,
  onChange,
}: {
  config: BotConfig;
  onChange: (config: BotConfig) => void;
}) {
  const tags = config.tickets.tags;

  function setTags(next: TicketTag[]) {
    onChange({ ...config, tickets: { ...config.tickets, tags: next } });
  }

  function updateTag(index: number, tag: TicketTag) {
    setTags(tags.map((entry, entryIndex) => (entryIndex === index ? tag : entry)));
  }

  function addTag() {
    const id = uniqueId(config, "new-tag");
    const next: TicketTag = {
      id,
      label: "New tag",
      color: TAG_COLORS[tags.length % TAG_COLORS.length],
    };
    setTags([...tags, next]);
  }

  function removeTag(index: number) {
    const tag = tags[index];
    if (!tag) return;
    if (
      !window.confirm(
        `Delete the “${tag.label}” tag? Tickets keep the tag id but it will no longer be selectable.`,
      )
    ) {
      return;
    }
    setTags(tags.filter((_, entryIndex) => entryIndex !== index));
  }

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium text-white">
            <Tags className="h-4 w-4 text-ink-400" /> Ticket tags
          </p>
          <p className="mt-0.5 max-w-2xl text-xs leading-5 text-ink-500">
            Staff can attach a few of these tags to a ticket. They show up in the Tickets list and
            on the ticket page. Only the tags defined here are selectable.
          </p>
        </div>
        <button type="button" onClick={addTag} className="btn-primary h-8 px-3 text-xs">
          <Plus className="h-3.5 w-3.5" /> Add tag
        </button>
      </div>

      {tags.length === 0 ? (
        <div className="card p-8 text-center">
          <Tags className="mx-auto h-5 w-5 text-ink-500" />
          <p className="mt-2 text-sm text-ink-300">No tags yet.</p>
          <p className="mt-1 text-xs text-ink-500">
            Add a tag above and it becomes available on every ticket.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {tags.map((tag, index) => (
            <div key={`${tag.id}-${index}`} className="card p-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className="grid h-9 w-9 place-items-center rounded-md border border-white/10"
                    style={{ backgroundColor: `${tag.color}22`, color: tag.color }}
                  >
                    <Tags className="h-4 w-4" />
                  </span>
                  <input
                    type="color"
                    value={tag.color}
                    onChange={(event) => updateTag(index, { ...tag, color: event.target.value })}
                    className="h-9 w-10 cursor-pointer rounded border border-white/10 bg-transparent p-1"
                    aria-label="Tag colour"
                  />
                </div>
                <Field label="Label" className="min-w-[180px] flex-1">
                  <input
                    className="input"
                    value={tag.label}
                    maxLength={40}
                    onChange={(event) => updateTag(index, { ...tag, label: event.target.value })}
                  />
                </Field>
                <Field label="Tag ID" hint="Stored on tickets." className="min-w-[160px] flex-1">
                  <input
                    className="input font-mono text-xs"
                    value={tag.id}
                    maxLength={40}
                    onChange={(event) =>
                      updateTag(index, {
                        ...tag,
                        id: event.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "-"),
                      })
                    }
                  />
                </Field>
                <button
                  type="button"
                  onClick={() => removeTag(index)}
                  className="grid h-9 w-9 place-items-center rounded text-ink-500 hover:bg-red-500/10 hover:text-red-300"
                  aria-label="Delete tag"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
