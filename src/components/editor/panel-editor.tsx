"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Download,
  Image as ImageIcon,
  Loader2,
  Minus,
  MousePointerClick,
  Plus,
  Rows3,
  Send,
  Trash2,
  Type,
  Upload,
} from "lucide-react";
import type { BotConfig, PanelBlock, PanelConfig } from "@shared/types";
import { ChannelSelect, Field, ImageInput, type ChannelOption } from "./fields";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inline(value: string): string {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, "<code>$1</code>")
    .replace(/\n/g, "<br>");
}

function markdown(value: string): string {
  return value
    .split("\n")
    .map((line) => {
      if (line.startsWith("### ")) return `<h3>${inline(line.slice(4))}</h3>`;
      if (line.startsWith("## ")) return `<h2>${inline(line.slice(3))}</h2>`;
      if (line.startsWith("# ")) return `<h2>${inline(line.slice(2))}</h2>`;
      if (line.startsWith("> ")) return `<blockquote>${inline(line.slice(2))}</blockquote>`;
      return `<p>${inline(line) || "<br>"}</p>`;
    })
    .join("");
}

function blockLabel(block: PanelBlock): string {
  switch (block.type) {
    case "text":
      return "Text display";
    case "section":
      return "Section";
    case "separator":
      return "Separator";
    case "gallery":
      return "Media gallery";
    case "select":
      return "Ticket dropdown";
    case "button":
      return "Button";
  }
}

const MAX_IMPORT_BLOCKS = 20;
const DEFAULT_ACCENT = "#3291ff";

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Rebuilds a safe PanelBlock from untrusted JSON. */
function parseBlock(input: unknown): PanelBlock | null {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  switch (raw.type) {
    case "text":
      return { type: "text", content: text(raw.content).slice(0, 4000) };
    case "separator":
      return {
        type: "separator",
        spacing: raw.spacing === "large" ? "large" : "small",
        divider: raw.divider !== false,
      };
    case "section": {
      const thumbnail = text(raw.thumbnail).trim();
      return {
        type: "section",
        content: text(raw.content).slice(0, 4000),
        thumbnail: /^https?:\/\//i.test(thumbnail) ? thumbnail.slice(0, 500) : "",
      };
    }
    case "gallery": {
      const items = Array.isArray(raw.items) ? raw.items : [];
      return {
        type: "gallery",
        items: items
          .map((item) => {
            const entry = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
            const url = text(entry.url).trim();
            return {
              url: /^https?:\/\//i.test(url) ? url.slice(0, 500) : "",
              description: text(entry.description).slice(0, 200),
            };
          })
          .filter((item) => item.url.length > 0)
          .slice(0, 10),
      };
    }
    case "button": {
      const url = text(raw.url).trim();
      return {
        type: "button",
        label: text(raw.label).trim().slice(0, 80) || "Open a ticket",
        action: raw.action === "link" ? "link" : "ticket",
        categoryId: text(raw.categoryId).trim().slice(0, 40),
        url: /^https?:\/\//i.test(url) ? url.slice(0, 500) : "",
      };
    }
    case "select":
    case "buttons": {
      // "buttons" is accepted for files exported by older versions.
      const categories = Array.isArray(raw.categories)
        ? Array.from(
            new Set(
              raw.categories
                .filter((entry): entry is string => typeof entry === "string")
                .map((entry) => entry.trim())
                .filter(Boolean),
            ),
          ).slice(0, 25)
        : [];
      return {
        type: "select",
        placeholder:
          text(raw.placeholder).trim().slice(0, 150) || "Choose a ticket category…",
        categories,
      };
    }
    default:
      return null;
  }
}

/** Accepts either a wrapper object or a bare `{ accentColor, blocks }` file. */
function parseContainerFile(input: unknown): PanelConfig | null {
  const source = Array.isArray(input)
    ? input
    : input && typeof input === "object" && Array.isArray((input as Record<string, unknown>).blocks)
      ? ((input as Record<string, unknown>).blocks as unknown[])
      : null;
  if (!source) {
    return null;
  }
  const blocks = source
    .map(parseBlock)
    .filter((block): block is PanelBlock => block !== null)
    .slice(0, MAX_IMPORT_BLOCKS);
  if (blocks.length === 0) {
    return null;
  }
  const accent =
    !Array.isArray(input) && input && typeof input === "object"
      ? text((input as Record<string, unknown>).accentColor).trim()
      : "";
  const accentColor = /^#?[0-9a-fA-F]{6}$/.test(accent)
    ? (accent.startsWith("#") ? accent : `#${accent}`).toLowerCase()
    : DEFAULT_ACCENT;
  return { accentColor, messageId: "", blocks };
}

function BlockIcon({ block }: { block: PanelBlock }) {
  const className = "h-3.5 w-3.5";
  switch (block.type) {
    case "text":
      return <Type className={className} />;
    case "section":
      return <Rows3 className={className} />;
    case "separator":
      return <Minus className={className} />;
    case "gallery":
      return <ImageIcon className={className} />;
    case "select":
      return <ChevronDown className={className} />;
    case "button":
      return <MousePointerClick className={className} />;
  }
}

function PanelPreview({
  config,
  panel,
  mode,
}: {
  config: BotConfig;
  panel: PanelConfig;
  mode: "tickets" | "create";
}) {
  return (
    <div className="overflow-hidden rounded-lg bg-[#313338] p-3">
      <div className="mb-2 flex items-center gap-2 px-1">
        <span className="h-2 w-2 rounded-full bg-[#ed4245]" />
        <span className="h-2 w-2 rounded-full bg-[#f0b232]" />
        <span className="h-2 w-2 rounded-full bg-[#23a55a]" />
        <span className="ml-2 text-[10px] text-[#949ba4]">
          {mode === "create" ? "# announcements" : "# support"} · Discord preview
        </span>
      </div>
      <div className="rounded-md border-l-[3px] bg-[#2b2d31] p-4" style={{ borderLeftColor: panel.accentColor }}>
        <div className="space-y-2.5">
          {panel.blocks.map((block, index) => {
            if (block.type === "text") {
              return (
                <div
                  key={index}
                  className="discord-md text-[13px] leading-6 text-[#dbdee1]"
                  dangerouslySetInnerHTML={{ __html: markdown(block.content) }}
                />
              );
            }
            if (block.type === "separator") {
              return (
                <hr
                  key={index}
                  className={`border-[#3f4147] ${block.spacing === "large" ? "my-4" : "my-2"}`}
                />
              );
            }
            if (block.type === "section") {
              return (
                <div key={index} className="flex items-start gap-3">
                  <div
                    className="discord-md min-w-0 flex-1 text-[13px] leading-6 text-[#dbdee1]"
                    dangerouslySetInnerHTML={{ __html: markdown(block.content) }}
                  />
                  {block.thumbnail && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={block.thumbnail}
                      alt=""
                      className="h-16 w-16 shrink-0 rounded-md bg-[#1e1f22] object-cover"
                    />
                  )}
                </div>
              );
            }
            if (block.type === "gallery") {
              return (
                <div key={index} className="grid grid-cols-2 gap-2">
                  {block.items.map((item, itemIndex) => (
                    <div key={itemIndex} className="overflow-hidden rounded-md bg-[#1e1f22]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.url} alt={item.description} className="h-24 w-full object-cover" />
                    </div>
                  ))}
                </div>
              );
            }
            if (block.type === "button") {
              const category = config.tickets.categories.find(
                (entry) => entry.id === block.categoryId,
              );
              const missingTarget =
                block.action === "link" ? !block.url : !category;
              return (
                <div key={index} className="pt-1">
                  <span
                    className={`inline-flex items-center rounded bg-[#5865f2] px-3 py-1.5 text-[13px] font-medium text-white ${
                      missingTarget ? "opacity-50" : ""
                    }`}
                  >
                    {block.label || "Button"}
                  </span>
                  <p className="mt-1 text-[10px] text-[#949ba4]">
                    {block.action === "link"
                      ? block.url || "Add a link URL to enable this button"
                      : category
                        ? `Opens a ${category.label} ticket`
                        : "Choose a ticket category to enable this button"}
                  </p>
                </div>
              );
            }
            const wanted = new Set(block.categories);
            const categories =
              block.categories.length === 0
                ? config.tickets.categories
                : config.tickets.categories.filter((category) => wanted.has(category.id));
            return (
              <div key={index} className="pt-1">
                <div className="flex items-center justify-between rounded border border-[#3f4147] bg-[#1e1f22] px-3 py-2 text-[13px] text-[#949ba4]">
                  <span>{block.placeholder || "Choose a ticket category…"}</span>
                  <ChevronDown className="h-4 w-4" />
                </div>
                <p className="mt-1 text-[10px] text-[#949ba4]">
                  {categories.length === 0
                    ? "No ticket categories configured"
                    : `${categories.length} categor${categories.length === 1 ? "y" : "ies"} in the dropdown`}
                </p>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 px-1 text-[10px] text-[#949ba4]">
        {mode === "create"
          ? "Send this container to any text channel. It is a one-off message and does not change the ticket panel."
          : "The dropdown opens a private thread. The opener chats there; staff answer from the website."}
      </p>
    </div>
  );
}

export function PanelEditor({
  config,
  onChange,
  channels,
  mode = "tickets",
}: {
  config: BotConfig;
  onChange: (config: BotConfig) => void;
  channels: ChannelOption[];
  mode?: "tickets" | "create";
}) {
  const isCreate = mode === "create";
  const panel = isCreate ? config.customPanel : config.panel;
  const [sendChannelId, setSendChannelId] = useState("");
  const [sending, setSending] = useState(false);
  const [sendNotice, setSendNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [fileNotice, setFileNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function sendContainer() {
    if (!sendChannelId || sending) {
      return;
    }
    setSending(true);
    setSendNotice(null);
    try {
      const response = await fetch("/api/panel/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: { ...config, panel: config.customPanel },
          channelId: sendChannelId,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setSendNotice({ tone: "error", text: data.error ?? "Could not send the container." });
        return;
      }
      setSendNotice({ tone: "ok", text: "Container sent to the selected channel." });
    } catch {
      setSendNotice({ tone: "error", text: "Could not reach the dashboard. Try again." });
    } finally {
      setSending(false);
    }
  }

  function setPanel(next: PanelConfig) {
    if (isCreate) {
      onChange({ ...config, customPanel: next });
    } else {
      onChange({ ...config, panel: next });
    }
  }

  function setBlocks(blocks: PanelBlock[]) {
    setPanel({ ...panel, blocks });
  }

  function updateBlock(index: number, block: PanelBlock) {
    setBlocks(panel.blocks.map((entry, entryIndex) => (entryIndex === index ? block : entry)));
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= panel.blocks.length) return;
    const blocks = panel.blocks.slice();
    const [block] = blocks.splice(index, 1);
    blocks.splice(target, 0, block);
    setBlocks(blocks);
  }

  function add(block: PanelBlock) {
    setBlocks([...panel.blocks, block]);
  }

  function exportContainer() {
    const payload = {
      type: "servans-container",
      version: 1,
      exportedAt: new Date().toISOString(),
      accentColor: panel.accentColor,
      blocks: panel.blocks,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `servans-container-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setFileNotice({
      tone: "ok",
      text: `Exported ${panel.blocks.length} block${panel.blocks.length === 1 ? "" : "s"}.`,
    });
  }

  async function importContainer(file: File) {
    setFileNotice(null);
    try {
      const parsed = parseContainerFile(JSON.parse(await file.text()));
      if (!parsed) {
        setFileNotice({
          tone: "error",
          text: "That file is not a valid container export — it has no usable blocks.",
        });
        return;
      }
      if (
        !window.confirm(
          `Replace the current container with the imported one (${parsed.blocks.length} block${
            parsed.blocks.length === 1 ? "" : "s"
          })?`,
        )
      ) {
        return;
      }
      setPanel(parsed);
      setFileNotice({
        tone: "ok",
        text: `Imported ${parsed.blocks.length} block${parsed.blocks.length === 1 ? "" : "s"}. Save to keep it.`,
      });
    } catch {
      setFileNotice({
        tone: "error",
        text: "Could not read that file. Choose a valid container .json export.",
      });
    }
  }

  const addButtons = [
    { label: "Text", icon: Type, block: { type: "text", content: "New text block" } as PanelBlock },
    {
      label: "Section",
      icon: Rows3,
      block: { type: "section", content: "Section text", thumbnail: "" } as PanelBlock,
    },
    {
      label: "Separator",
      icon: Minus,
      block: { type: "separator", spacing: "small", divider: true } as PanelBlock,
    },
    {
      label: "Gallery",
      icon: ImageIcon,
      block: { type: "gallery", items: [{ url: "", description: "" }] } as PanelBlock,
    },
    {
      label: "Dropdown",
      icon: ChevronDown,
      block: {
        type: "select",
        placeholder: "Choose a ticket category…",
        categories: [],
      } as PanelBlock,
    },
    {
      label: "Button",
      icon: MousePointerClick,
      block: {
        type: "button",
        label: "Open a ticket",
        action: "ticket",
        categoryId: "",
        url: "",
      } as PanelBlock,
    },
  ];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="space-y-3">
        {!isCreate && (
          <div className="card p-4">
            <Field
              label="Panel channel"
              hint="The container is sent to this channel. Publishing again updates the same message."
            >
              <ChannelSelect
                value={config.tickets.panelChannelId}
                onChange={(value) =>
                  onChange({
                    ...config,
                    tickets: { ...config.tickets, panelChannelId: value },
                  })
                }
                channels={channels}
                type={0}
                noneLabel="Choose a channel"
              />
            </Field>
          </div>
        )}

        {isCreate && (
          <div className="card p-4">
            <p className="text-sm font-medium text-white">Send this container</p>
            <p className="mt-1 text-xs leading-5 text-ink-500">
              Build a one-off container below, then send it to any text channel. This does not
              change the saved ticket panel.
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <Field label="Channel" className="min-w-[220px] flex-1">
                <ChannelSelect
                  value={sendChannelId}
                  onChange={setSendChannelId}
                  channels={channels}
                  type={0}
                  noneLabel="Choose a channel"
                />
              </Field>
              <button
                type="button"
                onClick={() => void sendContainer()}
                disabled={!sendChannelId || sending}
                className="btn-primary h-10 px-3 text-xs"
              >
                {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Send container
              </button>
            </div>
            {sendNotice && (
              <p
                className={`mt-2 text-[11px] ${
                  sendNotice.tone === "ok" ? "text-emerald-300" : "text-red-300"
                }`}
              >
                {sendNotice.text}
              </p>
            )}

            <div className="mt-3 border-t border-white/[0.07] pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={exportContainer}
                  disabled={panel.blocks.length === 0}
                  className="btn-secondary h-8 px-2.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> Export .json
                </button>
                <label className="btn-secondary h-8 cursor-pointer px-2.5 text-xs">
                  <Upload className="h-3.5 w-3.5" /> Import .json
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) {
                        void importContainer(file);
                      }
                      event.target.value = "";
                    }}
                  />
                </label>
                <p className="text-[11px] text-ink-500">
                  Back up a container or reuse it on another server.
                </p>
              </div>
              {fileNotice && (
                <p
                  className={`mt-2 text-[11px] ${
                    fileNotice.tone === "ok" ? "text-emerald-300" : "text-red-300"
                  }`}
                >
                  {fileNotice.text}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="card p-4">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Container accent" hint="The colour bar on the left of the container." className="flex-1">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={panel.accentColor}
                  onChange={(event) =>
                    setPanel({ ...panel, accentColor: event.target.value })
                  }
                  className="h-10 w-12 cursor-pointer rounded border border-white/10 bg-ink-900 p-1"
                />
                <input
                  className="input font-mono uppercase"
                  value={panel.accentColor}
                  onChange={(event) =>
                    setPanel({ ...panel, accentColor: event.target.value })
                  }
                  maxLength={7}
                />
              </div>
            </Field>
            <div className="rounded-md border border-white/10 bg-ink-900 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-ink-500">Blocks</p>
              <p className="font-mono text-sm text-white">{panel.blocks.length}</p>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          {panel.blocks.map((block, index) => (
            <div key={index} className="card p-3">
              <div className="flex items-center gap-2">
                <GripHandle>
                  <BlockIcon block={block} />
                </GripHandle>
                <span className="text-xs font-medium text-white">{blockLabel(block)}</span>
                <span className="font-mono text-[10px] text-ink-600">#{index + 1}</span>
                <div className="ml-auto flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => move(index, -1)}
                    disabled={index === 0}
                    className="grid h-7 w-7 place-items-center rounded text-ink-500 hover:bg-white/5 hover:text-white disabled:opacity-30"
                    aria-label="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(index, 1)}
                    disabled={index === panel.blocks.length - 1}
                    className="grid h-7 w-7 place-items-center rounded text-ink-500 hover:bg-white/5 hover:text-white disabled:opacity-30"
                    aria-label="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setBlocks(panel.blocks.filter((_, entryIndex) => entryIndex !== index))}
                    className="grid h-7 w-7 place-items-center rounded text-ink-500 hover:bg-red-500/10 hover:text-red-300"
                    aria-label="Delete block"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-3">
                {block.type === "text" && (
                  <>
                    <textarea
                      className="textarea font-mono text-[12.5px]"
                      rows={4}
                      value={block.content}
                      onChange={(event) => updateBlock(index, { ...block, content: event.target.value })}
                      placeholder="## Support&#10;How can we help?"
                      maxLength={4000}
                    />
                    <div className="mt-1 flex items-center justify-between">
                      <p className="text-[10px] text-ink-600">
                        Markdown works: ## heading, **bold**, *italic*, `code`.
                      </p>
                      <span className="font-mono text-[10px] text-ink-600">
                        {block.content.length}/4000
                      </span>
                    </div>
                  </>
                )}

                {block.type === "section" && (
                  <div className="space-y-2">
                    <textarea
                      className="textarea"
                      rows={3}
                      value={block.content}
                      onChange={(event) => updateBlock(index, { ...block, content: event.target.value })}
                      placeholder="Section text"
                      maxLength={4000}
                    />
                    <Field label="Thumbnail" hint="Upload a picture or paste an https image URL.">
                      <ImageInput
                        value={block.thumbnail}
                        onChange={(value) => updateBlock(index, { ...block, thumbnail: value })}
                      />
                    </Field>
                  </div>
                )}

                {block.type === "separator" && (
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Spacing">
                      <select
                        className="select"
                        value={block.spacing}
                        onChange={(event) =>
                          updateBlock(index, {
                            ...block,
                            spacing: event.target.value === "large" ? "large" : "small",
                          })
                        }
                      >
                        <option value="small">Small</option>
                        <option value="large">Large</option>
                      </select>
                    </Field>
                    <Field label="Divider">
                      <select
                        className="select"
                        value={block.divider ? "yes" : "no"}
                        onChange={(event) =>
                          updateBlock(index, { ...block, divider: event.target.value === "yes" })
                        }
                      >
                        <option value="yes">Visible line</option>
                        <option value="no">Space only</option>
                      </select>
                    </Field>
                  </div>
                )}

                {block.type === "gallery" && (
                  <div className="space-y-2">
                    {block.items.map((item, itemIndex) => (
                      <div key={itemIndex} className="flex items-start gap-2">
                        <div className="grid min-w-0 flex-1 gap-1.5">
                          <ImageInput
                            value={item.url}
                            onChange={(value) =>
                              updateBlock(index, {
                                ...block,
                                items: block.items.map((entry, entryIndex) =>
                                  entryIndex === itemIndex ? { ...entry, url: value } : entry,
                                ),
                              })
                            }
                          />
                          <input
                            className="input h-8 text-xs"
                            value={item.description}
                            placeholder="Alt text (optional)"
                            onChange={(event) =>
                              updateBlock(index, {
                                ...block,
                                items: block.items.map((entry, entryIndex) =>
                                  entryIndex === itemIndex
                                    ? { ...entry, description: event.target.value }
                                    : entry,
                                ),
                              })
                            }
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock(index, {
                              ...block,
                              items: block.items.filter((_, entryIndex) => entryIndex !== itemIndex),
                            })
                          }
                          className="grid h-9 w-9 shrink-0 place-items-center rounded text-ink-500 hover:bg-red-500/10 hover:text-red-300"
                          aria-label="Remove image"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateBlock(index, {
                          ...block,
                          items: [...block.items, { url: "", description: "" }],
                        })
                      }
                      className="btn-secondary h-8 px-3 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add image
                    </button>
                  </div>
                )}

                {block.type === "select" && (
                  <div className="space-y-2">
                    <Field label="Placeholder" hint="Shown before a category is selected.">
                      <input
                        className="input"
                        value={block.placeholder}
                        maxLength={150}
                        onChange={(event) =>
                          updateBlock(index, { ...block, placeholder: event.target.value })
                        }
                      />
                    </Field>
                    <p className="text-[11px] leading-5 text-ink-500">
                      Pick which categories appear in the dropdown. Leave all unchecked to show every
                      category automatically (including new ones).
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {config.tickets.categories.map((category) => {
                        const active = block.categories.includes(category.id);
                        return (
                          <button
                            key={category.id}
                            type="button"
                            onClick={() =>
                              updateBlock(index, {
                                ...block,
                                categories: active
                                  ? block.categories.filter((id) => id !== category.id)
                                  : [...block.categories, category.id],
                              })
                            }
                            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] transition-colors ${
                              active
                                ? "border-accent/40 bg-accent/10 text-white"
                                : "border-white/10 bg-ink-900 text-ink-400 hover:text-white"
                            }`}
                          >
                            {category.emoji && <span>{category.emoji}</span>}
                            {category.label}
                          </button>
                        );
                      })}
                    </div>
                    <p className="font-mono text-[10px] text-ink-600">
                      {block.categories.length === 0
                        ? "Showing all categories"
                        : `${block.categories.length} selected`}
                    </p>
                  </div>
                )}

                {block.type === "button" && (
                  <div className="space-y-2">
                    <Field label="Label" hint="The text shown on the button.">
                      <input
                        className="input"
                        value={block.label}
                        maxLength={80}
                        placeholder="Open a ticket"
                        onChange={(event) =>
                          updateBlock(index, { ...block, label: event.target.value })
                        }
                      />
                    </Field>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Field
                        label="Action"
                        hint="Open a ticket or send people to a link."
                      >
                        <select
                          className="select"
                          value={block.action}
                          onChange={(event) =>
                            updateBlock(index, {
                              ...block,
                              action: event.target.value === "link" ? "link" : "ticket",
                            })
                          }
                        >
                          <option value="ticket">Open a ticket</option>
                          <option value="link">Open a link</option>
                        </select>
                      </Field>
                      {block.action === "ticket" ? (
                        <Field
                          label="Ticket category"
                          hint="The category opened when the button is pressed."
                        >
                          <select
                            className="select"
                            value={block.categoryId}
                            onChange={(event) =>
                              updateBlock(index, { ...block, categoryId: event.target.value })
                            }
                          >
                            <option value="">Choose a category</option>
                            {config.tickets.categories.map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.label}
                              </option>
                            ))}
                          </select>
                        </Field>
                      ) : (
                        <Field
                          label="Link URL"
                          hint="Must start with https:// and opens in the browser."
                        >
                          <input
                            className="input"
                            value={block.url}
                            maxLength={500}
                            placeholder="https://example.com"
                            onChange={(event) =>
                              updateBlock(index, { ...block, url: event.target.value })
                            }
                          />
                        </Field>
                      )}
                    </div>
                    <p className="text-[11px] leading-5 text-ink-500">
                      Link buttons open a web page. Ticket buttons open a private ticket in
                      the chosen category without a dropdown.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="card p-3">
          <p className="label">Add a block</p>
          <div className="flex flex-wrap gap-1.5">
            {addButtons.map((entry) => (
              <button
                key={entry.label}
                type="button"
                onClick={() => add(entry.block)}
                className="btn-secondary h-8 px-2.5 text-xs"
              >
                <entry.icon className="h-3.5 w-3.5" />
                {entry.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="lg:sticky lg:top-6">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[10px] font-medium uppercase tracking-wider text-ink-500">
            Live preview
          </p>
          <span className="badge">Components V2</span>
        </div>
        <PanelPreview config={config} panel={panel} mode={mode} />
        <p className="mt-2 text-[11px] leading-5 text-ink-500">
          The panel is posted with a single container. Discord limits a message to 40 total
          components; keep the block count reasonable.
        </p>
      </div>
    </div>
  );
}

function GripHandle({ children }: { children: React.ReactNode }) {
  return (
    <span className="grid h-6 w-6 place-items-center rounded border border-white/10 bg-ink-900 text-ink-400">
      {children}
    </span>
  );
}
