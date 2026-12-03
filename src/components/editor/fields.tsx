"use client";

import { useState } from "react";
import { Loader2, Plus, Upload, X } from "lucide-react";

export type ChannelOption = {
  id: string;
  name: string;
  type: number;
  parent_id: string | null;
};

export type RoleOption = {
  id: string;
  name: string;
  color: number;
};

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint block">{hint}</span>}
    </label>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-start gap-3 rounded-md border border-white/10 bg-ink-900 p-3 text-left transition-colors hover:border-white/20"
    >
      <span className={`switch mt-0.5 ${checked ? "switch-on" : ""}`}>
        <span className={`switch-knob ${checked ? "translate-x-[18px]" : "translate-x-[3px]"}`} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm text-white">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] leading-5 text-ink-500">{hint}</span>}
      </span>
    </button>
  );
}

export function ChannelSelect({
  value,
  onChange,
  channels,
  type,
  allowNone = true,
  noneLabel = "None",
}: {
  value: string;
  onChange: (value: string) => void;
  channels: ChannelOption[];
  /** Channel type, or a list of allowed types (for example text + announcement). */
  type: number | number[];
  allowNone?: boolean;
  noneLabel?: string;
}) {
  const allowed = Array.isArray(type) ? type : [type];
  const options = channels.filter((channel) => allowed.includes(channel.type));
  const known = options.some((channel) => channel.id === value);
  return (
    <select className="select" value={value} onChange={(event) => onChange(event.target.value)}>
      {allowNone && <option value="">{noneLabel}</option>}
      {!known && value && <option value={value}>Unknown channel · {value}</option>}
      {options.map((channel) => (
        <option key={channel.id} value={channel.id}>
          {channel.type === 4 ? `📁 ${channel.name}` : `# ${channel.name}`}
        </option>
      ))}
    </select>
  );
}

/**
 * Image URL field with an upload button. Uploaded files are stored in
 * MongoDB (or DATA_DIR without Mongo) and served from /api/uploads/:id.
 */
export function ImageInput({
  value,
  onChange,
  placeholder = "https://…/image.png",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/uploads", { method: "POST", body: form });
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        setError(data.error ?? "Could not upload the image.");
        return;
      }
      onChange(data.url);
    } catch {
      setError("Could not upload the image.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <input
          className="input h-9"
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
        <label className="btn-secondary h-9 shrink-0 cursor-pointer px-3 text-xs">
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          Upload
          <input
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="sr-only"
            disabled={uploading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void upload(file);
              }
              event.target.value = "";
            }}
          />
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="grid h-9 w-9 shrink-0 place-items-center rounded text-ink-500 hover:bg-red-500/10 hover:text-red-300"
            aria-label="Clear image"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {value && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={value}
          alt=""
          className="h-20 w-full rounded-md border border-white/10 bg-ink-900 object-cover"
        />
      )}
      {error && <p className="text-[10px] text-red-300">{error}</p>}
    </div>
  );
}

export function RolePicker({
  selected,
  onChange,
  roles,
  placeholder = "Add a role…",
}: {
  selected: string[];
  onChange: (value: string[]) => void;
  roles: RoleOption[];
  placeholder?: string;
}) {
  const known = new Map(roles.map((role) => [role.id, role.name]));
  const available = roles.filter((role) => !selected.includes(role.id));
  return (
    <div className="rounded-md border border-white/10 bg-ink-900 p-2">
      <div className="flex flex-wrap gap-1.5">
        {selected.length === 0 && (
          <span className="px-1 py-1 text-[11px] text-ink-500">No roles selected</span>
        )}
        {selected.map((id) => (
          <span
            key={id}
            className="inline-flex items-center gap-1.5 rounded border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-ink-200"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-accent/70" />
            {known.get(id) ?? `Unknown role · ${id}`}
            <button
              type="button"
              onClick={() => onChange(selected.filter((entry) => entry !== id))}
              className="text-ink-500 transition-colors hover:text-white"
              aria-label={`Remove ${known.get(id) ?? id}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      {roles.length > 0 ? (
        <div className="mt-2 flex items-center gap-1.5 border-t border-white/[0.06] pt-2">
          <Plus className="h-3 w-3 shrink-0 text-ink-500" />
          <select
            className="h-7 min-w-0 flex-1 rounded border border-white/10 bg-ink-850 px-2 text-[11px] text-ink-300 focus:outline-none"
            value=""
            onChange={(event) => {
              if (event.target.value) {
                onChange([...selected, event.target.value]);
              }
            }}
          >
            <option value="">{placeholder}</option>
            {available.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p className="mt-2 border-t border-white/[0.06] pt-2 text-[10px] text-ink-600">
          Set the bot token and guild ID to load the server&apos;s roles.
        </p>
      )}
    </div>
  );
}
