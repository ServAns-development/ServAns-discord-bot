"use client";

import { MessageSquare, Plus, Trash2 } from "lucide-react";
import type { BotConfig, TicketSnippet } from "@shared/types";
import { Field } from "./fields";

function uniqueId(config: BotConfig, base: string): string {
  const used = new Set(config.tickets.snippets.map((snippet) => snippet.id));
  let candidate =
    base
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 36) || "snippet";
  let index = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${index}`.slice(0, 40);
    index += 1;
  }
  return candidate;
}

export function SnippetsEditor({
  config,
  onChange,
}: {
  config: BotConfig;
  onChange: (config: BotConfig) => void;
}) {
  const snippets = config.tickets.snippets;

  function setSnippets(next: TicketSnippet[]) {
    onChange({ ...config, tickets: { ...config.tickets, snippets: next } });
  }

  function updateSnippet(index: number, snippet: TicketSnippet) {
    setSnippets(
      snippets.map((entry, entryIndex) => (entryIndex === index ? snippet : entry)),
    );
  }

  function addSnippet() {
    const id = uniqueId(config, "new-snippet");
    setSnippets([
      ...snippets,
      {
        id,
        label: "New snippet",
        content: "",
      },
    ]);
  }

  function removeSnippet(index: number) {
    const snippet = snippets[index];
    if (!snippet) return;
    if (!window.confirm(`Delete the “${snippet.label}” snippet?`)) {
      return;
    }
    setSnippets(snippets.filter((_, entryIndex) => entryIndex !== index));
  }

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium text-white">
            <MessageSquare className="h-4 w-4 text-ink-400" /> Canned responses
          </p>
          <p className="mt-0.5 max-w-2xl text-xs leading-5 text-ink-500">
            Staff can insert these saved replies into the ticket composer with one click. Use
            Discord markdown and mentions just like a normal message.
          </p>
        </div>
        <button type="button" onClick={addSnippet} className="btn-primary h-8 px-3 text-xs">
          <Plus className="h-3.5 w-3.5" /> Add snippet
        </button>
      </div>

      {snippets.length === 0 ? (
        <div className="card p-8 text-center">
          <MessageSquare className="mx-auto h-5 w-5 text-ink-500" />
          <p className="mt-2 text-sm text-ink-300">No canned responses yet.</p>
          <p className="mt-1 text-xs text-ink-500">
            Add one above and it becomes available in every ticket reply box.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {snippets.map((snippet, index) => (
            <div key={`${snippet.id}-${index}`} className="card p-3">
              <div className="flex flex-wrap items-start gap-3">
                <Field label="Label" hint="Shown in the composer menu." className="min-w-[180px] flex-1">
                  <input
                    className="input"
                    value={snippet.label}
                    maxLength={60}
                    onChange={(event) =>
                      updateSnippet(index, { ...snippet, label: event.target.value })
                    }
                  />
                </Field>
                <Field label="Snippet ID" hint="Stored in the config." className="min-w-[160px] flex-1">
                  <input
                    className="input font-mono text-xs"
                    value={snippet.id}
                    maxLength={40}
                    onChange={(event) =>
                      updateSnippet(index, {
                        ...snippet,
                        id: event.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "-"),
                      })
                    }
                  />
                </Field>
                <button
                  type="button"
                  onClick={() => removeSnippet(index)}
                  className="mt-5 grid h-9 w-9 place-items-center rounded text-ink-500 hover:bg-red-500/10 hover:text-red-300"
                  aria-label="Delete snippet"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Field
                label="Message"
                hint={`${snippet.content.length}/2000 characters`}
                className="mt-3"
              >
                <textarea
                  className="textarea min-h-[90px]"
                  value={snippet.content}
                  maxLength={2000}
                  placeholder="Write the canned reply…"
                  onChange={(event) =>
                    updateSnippet(index, { ...snippet, content: event.target.value })
                  }
                />
              </Field>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
