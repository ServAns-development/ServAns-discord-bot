"use client";

import {
  ArrowDown,
  ArrowUp,
  Image as ImageIcon,
  Minus,
  MousePointerClick,
  Plus,
  Rows3,
  Trash2,
  Type,
} from "lucide-react";
import type { BotConfig, PanelBlock } from "@shared/types";
import { ChannelSelect, Field, ImageInput, Toggle, type ChannelOption } from "./fields";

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
      return `<p>${inline(line) || "<br>"}</p>`;
    })
    .join("");
}

function preview(value: string): string {
  return value
    .replaceAll("{user}", "@Member")
    .replaceAll("{username}", "member")
    .replaceAll("{displayName}", "Member")
    .replaceAll("{server}", "ServAns")
    .replaceAll("{memberCount}", "1,204");
}

const ICONS: Record<PanelBlock["type"], typeof Type> = {
  text: Type,
  section: Rows3,
  separator: Minus,
  gallery: ImageIcon,
  select: Type,
  button: MousePointerClick,
};

export function WelcomeEditor({
  config,
  onChange,
  channels,
}: {
  config: BotConfig;
  onChange: (config: BotConfig) => void;
  channels: ChannelOption[];
}) {
  const welcome = config.welcome;

  function setWelcome(patch: Partial<BotConfig["welcome"]>) {
    onChange({ ...config, welcome: { ...welcome, ...patch } });
  }

  function setBlocks(blocks: PanelBlock[]) {
    setWelcome({ blocks });
  }

  function updateBlock(index: number, block: PanelBlock) {
    setBlocks(welcome.blocks.map((entry, entryIndex) => (entryIndex === index ? block : entry)));
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= welcome.blocks.length) return;
    const blocks = welcome.blocks.slice();
    const [block] = blocks.splice(index, 1);
    blocks.splice(target, 0, block);
    setBlocks(blocks);
  }

  const addButtons: { label: string; icon: typeof Type; block: PanelBlock }[] = [
    { label: "Text", icon: Type, block: { type: "text", content: "Welcome, {user}!" } },
    {
      label: "Section",
      icon: Rows3,
      block: { type: "section", content: "Section text", thumbnail: "" },
    },
    {
      label: "Separator",
      icon: Minus,
      block: { type: "separator", spacing: "small", divider: true },
    },
    {
      label: "Gallery",
      icon: ImageIcon,
      block: { type: "gallery", items: [{ url: "", description: "" }] },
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
      },
    },
  ];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="space-y-3">
        <div className="card space-y-3 p-4">
          <Toggle
            checked={welcome.enabled}
            onChange={(enabled) => setWelcome({ enabled })}
            label="Send a welcome container when someone joins"
            hint="The bot needs the Server Members privileged intent enabled in the Discord developer portal."
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Welcome channel" hint="Where the welcome container is posted.">
              <ChannelSelect
                value={welcome.channelId}
                onChange={(channelId) => setWelcome({ channelId })}
                channels={channels}
                type={0}
                noneLabel="Choose a channel"
              />
            </Field>
            <Field label="Container accent" hint="The colour bar on the left.">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={welcome.accentColor}
                  onChange={(event) => setWelcome({ accentColor: event.target.value })}
                  className="h-10 w-12 cursor-pointer rounded border border-white/10 bg-ink-900 p-1"
                />
                <input
                  className="input font-mono uppercase"
                  value={welcome.accentColor}
                  maxLength={7}
                  onChange={(event) => setWelcome({ accentColor: event.target.value })}
                />
              </div>
            </Field>
          </div>
          <p className="text-[11px] leading-5 text-ink-500">
            Placeholders: <code className="kbd">{"{user}"}</code>{" "}
            <code className="kbd">{"{username}"}</code>{" "}
            <code className="kbd">{"{displayName}"}</code>{" "}
            <code className="kbd">{"{server}"}</code>{" "}
            <code className="kbd">{"{memberCount}"}</code>
          </p>
        </div>

        <div className="space-y-2">
          {welcome.blocks.map((block, index) => {
            const Icon = ICONS[block.type];
            return (
              <div key={index} className="card p-3">
                <div className="flex items-center gap-2">
                  <span className="grid h-6 w-6 place-items-center rounded border border-white/10 bg-ink-900 text-ink-400">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-xs font-medium text-white">
                    {block.type === "text"
                      ? "Text display"
                      : block.type === "section"
                        ? "Section"
                        : block.type === "separator"
                          ? "Separator"
                          : block.type === "button"
                            ? "Button"
                            : "Media gallery"}
                  </span>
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
                      disabled={index === welcome.blocks.length - 1}
                      className="grid h-7 w-7 place-items-center rounded text-ink-500 hover:bg-white/5 hover:text-white disabled:opacity-30"
                      aria-label="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setBlocks(welcome.blocks.filter((_, entryIndex) => entryIndex !== index))}
                      className="grid h-7 w-7 place-items-center rounded text-ink-500 hover:bg-red-500/10 hover:text-red-300"
                      aria-label="Delete block"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-3">
                  {block.type === "text" && (
                    <textarea
                      className="textarea font-mono text-[12.5px]"
                      rows={3}
                      value={block.content}
                      maxLength={4000}
                      onChange={(event) => updateBlock(index, { ...block, content: event.target.value })}
                    />
                  )}

                  {block.type === "section" && (
                    <div className="space-y-2">
                      <textarea
                        className="textarea"
                        rows={3}
                        maxLength={4000}
                        value={block.content}
                        onChange={(event) => updateBlock(index, { ...block, content: event.target.value })}
                      />
                      <Field label="Thumbnail">
                        <ImageInput
                          value={block.thumbnail}
                          onChange={(thumbnail) => updateBlock(index, { ...block, thumbnail })}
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
                              onChange={(url) =>
                                updateBlock(index, {
                                  ...block,
                                  items: block.items.map((entry, entryIndex) =>
                                    entryIndex === itemIndex ? { ...entry, url } : entry,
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
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="card p-3">
          <p className="label">Add a block</p>
          <div className="flex flex-wrap gap-1.5">
            {addButtons.map((entry) => (
              <button
                key={entry.label}
                type="button"
                onClick={() => setBlocks([...welcome.blocks, entry.block])}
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
          <p className="text-[10px] font-medium uppercase tracking-wider text-ink-500">Live preview</p>
          <span className="badge">Welcome</span>
        </div>
        <div className="overflow-hidden rounded-lg bg-[#313338] p-3">
          <div className="mb-2 flex items-center gap-2 px-1">
            <span className="h-2 w-2 rounded-full bg-[#ed4245]" />
            <span className="h-2 w-2 rounded-full bg-[#f0b232]" />
            <span className="h-2 w-2 rounded-full bg-[#23a55a]" />
            <span className="ml-2 text-[10px] text-[#949ba4]"># welcome · Discord preview</span>
          </div>
          <div
            className="rounded-md border-l-[3px] bg-[#2b2d31] p-4"
            style={{ borderLeftColor: welcome.accentColor }}
          >
            <div className="space-y-2.5">
              {welcome.blocks.map((block, index) => {
                if (block.type === "text") {
                  return (
                    <div
                      key={index}
                      className="discord-md text-[13px] leading-6 text-[#dbdee1]"
                      dangerouslySetInnerHTML={{ __html: markdown(preview(block.content)) }}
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
                        dangerouslySetInnerHTML={{ __html: markdown(preview(block.content)) }}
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
                  const missingTarget = block.action === "link" ? !block.url : !category;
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
                return null;
              })}
            </div>
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-ink-500">
          The welcome is sent as a Components V2 container in the chosen channel.
        </p>
      </div>
    </div>
  );
}
