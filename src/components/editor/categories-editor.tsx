"use client";

import { Plus, Trash2 } from "lucide-react";
import type { BotConfig, ButtonStyle, TicketCategory } from "@shared/types";
import { ChannelSelect, Field, RolePicker, type ChannelOption, type RoleOption } from "./fields";

const STYLES: { value: ButtonStyle; label: string }[] = [
  { value: "primary", label: "Blurple" },
  { value: "secondary", label: "Grey" },
  { value: "success", label: "Green" },
  { value: "danger", label: "Red" },
];

function uniqueId(config: BotConfig, base: string): string {
  const used = new Set(config.tickets.categories.map((category) => category.id));
  let candidate = base
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36) || "category";
  let index = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${index}`.slice(0, 40);
    index += 1;
  }
  return candidate;
}

export function CategoriesEditor({
  config,
  onChange,
  channels,
  roles,
}: {
  config: BotConfig;
  onChange: (config: BotConfig) => void;
  channels: ChannelOption[];
  roles: RoleOption[];
}) {
  function setCategories(categories: TicketCategory[]) {
    onChange({ ...config, tickets: { ...config.tickets, categories } });
  }

  function updateCategory(index: number, category: TicketCategory) {
    const previous = config.tickets.categories[index];
    const categories = config.tickets.categories.map((entry, entryIndex) =>
      entryIndex === index ? category : entry,
    );
    if (previous.id !== category.id) {
      const blocks = config.panel.blocks.map((block) =>
        block.type === "buttons"
          ? {
              ...block,
              categories: block.categories.map((id) => (id === previous.id ? category.id : id)),
            }
          : block,
      );
      onChange({
        ...config,
        tickets: { ...config.tickets, categories },
        panel: { ...config.panel, blocks },
      });
      return;
    }
    setCategories(categories);
  }

  function addCategory() {
    const id = uniqueId(config, "new-category");
    const category: TicketCategory = {
      id,
      label: "New category",
      description: "What is this category for?",
      emoji: "💬",
      channelCategoryId: "",
      pingRoleIds: [],
      staffRoleIds: [],
      buttonStyle: "primary",
      welcome: "Thanks for reaching out! A member of the team will be with you shortly.",
    };
    setCategories([...config.tickets.categories, category]);
  }

  function removeCategory(index: number) {
    const category = config.tickets.categories[index];
    if (!category) return;
    if (config.tickets.categories.length <= 1) {
      window.alert("Keep at least one ticket category.");
      return;
    }
    if (!window.confirm(`Delete the “${category.label}” category? Existing tickets keep their label.`)) {
      return;
    }
    const categories = config.tickets.categories.filter((_, entryIndex) => entryIndex !== index);
    const blocks = config.panel.blocks.map((block) =>
      block.type === "buttons"
        ? { ...block, categories: block.categories.filter((id) => id !== category.id) }
        : block,
    );
    onChange({
      ...config,
      tickets: { ...config.tickets, categories },
      panel: { ...config.panel, blocks },
    });
  }

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm font-medium text-white">Ticket categories</p>
          <p className="mt-0.5 text-xs text-ink-500">
            Each category becomes a button on the panel and gets its own channel category and staff
            pings.
          </p>
        </div>
        <button type="button" onClick={addCategory} className="btn-primary h-8 px-3 text-xs">
          <Plus className="h-3.5 w-3.5" /> Add category
        </button>
      </div>

      {config.tickets.categories.map((category, index) => (
        <div key={`${category.id}-${index}`} className="card p-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-md border border-white/10 bg-white/[0.04] text-base">
              {category.emoji || "💬"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{category.label}</p>
              <p className="font-mono text-[10px] text-ink-500">{category.id}</p>
            </div>
            <button
              type="button"
              onClick={() => removeCategory(index)}
              className="grid h-7 w-7 place-items-center rounded text-ink-500 hover:bg-red-500/10 hover:text-red-300"
              aria-label="Delete category"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Label">
              <input
                className="input"
                value={category.label}
                maxLength={80}
                onChange={(event) => updateCategory(index, { ...category, label: event.target.value })}
              />
            </Field>
            <Field
              label="Category ID"
              hint="Used in button IDs. Changing it updates the panel buttons."
            >
              <input
                className="input font-mono text-xs"
                value={category.id}
                maxLength={40}
                onChange={(event) =>
                  updateCategory(index, {
                    ...category,
                    id: event.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "-"),
                  })
                }
              />
            </Field>
            <Field label="Emoji">
              <input
                className="input"
                value={category.emoji}
                maxLength={64}
                placeholder="💬 or <:name:id>"
                onChange={(event) => updateCategory(index, { ...category, emoji: event.target.value })}
              />
            </Field>
            <Field label="Button style">
              <select
                className="select"
                value={category.buttonStyle}
                onChange={(event) =>
                  updateCategory(index, {
                    ...category,
                    buttonStyle: event.target.value as ButtonStyle,
                  })
                }
              >
                {STYLES.map((style) => (
                  <option key={style.value} value={style.value}>
                    {style.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Description"
              hint="Shown on the category and used as the fallback welcome text."
              className="sm:col-span-2"
            >
              <input
                className="input"
                value={category.description}
                maxLength={300}
                onChange={(event) =>
                  updateCategory(index, { ...category, description: event.target.value })
                }
              />
            </Field>
            <Field
              label="Discord channel category"
              hint="Where ticket channels are created. Falls back to the default in General."
            >
              <ChannelSelect
                value={category.channelCategoryId}
                onChange={(value) => updateCategory(index, { ...category, channelCategoryId: value })}
                channels={channels}
                type={4}
                noneLabel="Use the default category"
              />
            </Field>
            <Field label="Ping roles on open" hint="Mentioned when a ticket is opened.">
              <RolePicker
                selected={category.pingRoleIds}
                onChange={(value) => updateCategory(index, { ...category, pingRoleIds: value })}
                roles={roles}
              />
            </Field>
            <Field
              label="Extra staff roles"
              hint="These roles can see and handle tickets in this category."
              className="sm:col-span-2"
            >
              <RolePicker
                selected={category.staffRoleIds}
                onChange={(value) => updateCategory(index, { ...category, staffRoleIds: value })}
                roles={roles}
              />
            </Field>
            <Field label="Welcome message" className="sm:col-span-2">
              <textarea
                className="textarea"
                rows={3}
                value={category.welcome}
                maxLength={1500}
                onChange={(event) => updateCategory(index, { ...category, welcome: event.target.value })}
              />
            </Field>
          </div>
        </div>
      ))}
    </div>
  );
}
