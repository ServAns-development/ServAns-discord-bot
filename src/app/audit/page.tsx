import Link from "next/link";
import { ScrollText, Search } from "lucide-react";
import { AUDIT_ACTION_GROUPS, auditActionLabel } from "@shared/audit-actions";
import { readConfig } from "@shared/config";
import { getStore, type AuditFilter } from "@shared/store";
import type { AuditEntry } from "@shared/types";
import { AppShell } from "@/components/app-shell";
import { Pagination } from "@/components/pagination";
import { PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { requireEditor } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit log" };

const PAGE_SIZE = 25;

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function actionTone(action: string): string {
  if (action === "ticket.close" || action === "ticket.escalate") {
    return "border-red-400/20 bg-red-400/10 text-red-300";
  }
  if (action === "ticket.transfer") {
    return "border-sky-400/20 bg-sky-400/10 text-sky-300";
  }
  if (action === "ticket.claim") {
    return "border-emerald-400/20 bg-emerald-400/10 text-emerald-300";
  }
  if (action === "ticket.unclaim" || action === "ticket.awaiting") {
    return "border-amber-400/20 bg-amber-400/10 text-amber-300";
  }
  if (action === "config.save") {
    return "border-violet-400/20 bg-violet-400/10 text-violet-300";
  }
  if (action === "panel.publish" || action === "panel.send") {
    return "border-accent/25 bg-accent/10 text-accent";
  }
  if (
    action === "moderation.ban" ||
    action === "moderation.tempban" ||
    action === "moderation.softban" ||
    action === "moderation.kick"
  ) {
    return "border-red-400/20 bg-red-400/10 text-red-300";
  }
  if (
    action === "moderation.timeout" ||
    action === "moderation.chatmute" ||
    action === "moderation.warn"
  ) {
    return "border-amber-400/20 bg-amber-400/10 text-amber-300";
  }
  if (
    action === "moderation.unchatmute" ||
    action === "moderation.unban" ||
    action === "moderation.clearwarnings"
  ) {
    return "border-emerald-400/20 bg-emerald-400/10 text-emerald-300";
  }
  if (action === "moderation.purge" || action === "moderation.slowmode") {
    return "border-sky-400/20 bg-sky-400/10 text-sky-300";
  }
  if (action === "moderation.nickname") {
    return "border-violet-400/20 bg-violet-400/10 text-violet-300";
  }
  return "border-white/10 bg-white/[0.04] text-ink-300";
}

function AuditRow({ entry }: { entry: AuditEntry }) {
  const ticketHref =
    entry.targetType === "ticket" && entry.targetId ? `/tickets/${entry.targetId}` : null;
  return (
    <div className="grid gap-2 px-4 py-3 sm:grid-cols-[150px_minmax(0,160px)_minmax(0,1fr)] sm:items-start sm:gap-3">
      <span className="font-mono text-[11px] text-ink-500">{formatDate(entry.at)}</span>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-white">{entry.actorName}</p>
        <p className="truncate font-mono text-[10px] text-ink-600">{entry.actorId}</p>
      </div>
      <div className="min-w-0">
        <span className={`badge ${actionTone(entry.action)}`}>
          {auditActionLabel(entry.action)}
        </span>
        <p className="mt-1.5 break-words text-xs leading-5 text-ink-300">{entry.summary}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-ink-600">
          {entry.targetLabel && <span>{entry.targetLabel}</span>}
          {ticketHref && (
            <Link
              href={ticketHref}
              className="font-medium text-accent transition-colors hover:text-white"
            >
              Open ticket →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string | string[];
    action?: string | string[];
    q?: string | string[];
  }>;
}) {
  const user = await requireEditor();
  const config = await readConfig();
  const params = await searchParams;
  const action = first(params.action).trim();
  const query = first(params.q).trim().slice(0, 100);

  const filter: AuditFilter = {};
  if (action) filter.action = action;
  if (query) filter.query = query;

  const store = getStore();
  await store.init();
  const total = await store.countAudit(filter);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested = Number.parseInt(first(params.page), 10);
  const page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), totalPages) : 1;
  const entries = await store.listAudit({
    ...filter,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const pageParams = new URLSearchParams();
  if (action) pageParams.set("action", action);
  if (query) pageParams.set("q", query);
  const queryPrefix = pageParams.toString();
  const basePath = `/audit?${queryPrefix ? `${queryPrefix}&` : ""}page=`;

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <PageHeader
          eyebrow={config.appName}
          title="Audit log"
          description="A permanent record of staff actions: ticket claims, transfers, escalations, close requests, configuration saves, outbound panel or changelog messages, and Discord moderation (timeouts, purges, chat mutes and bans). Visible to administrators and CEOs only."
        />

        <form
          method="get"
          action="/audit"
          className="card flex flex-wrap items-end gap-3 p-4"
        >
          <label className="min-w-[220px] flex-1 space-y-1.5">
            <span className="block text-[11px] font-medium text-ink-400">Search</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-500" />
              <input
                name="q"
                defaultValue={query}
                placeholder="Staff member, ticket or action…"
                className="input h-9 pl-8"
              />
            </div>
          </label>
          <label className="min-w-[200px] space-y-1.5">
            <span className="block text-[11px] font-medium text-ink-400">Action</span>
            <select name="action" defaultValue={action} className="input h-9">
              <option value="">All actions</option>
              {AUDIT_ACTION_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.actions.map((value) => (
                    <option key={value} value={value}>
                      {auditActionLabel(value)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-2">
            <button type="submit" className="btn-primary h-9 px-4 text-xs">
              Filter
            </button>
            {(action || query) && (
              <Link href="/audit" className="btn-ghost h-9 px-3 text-xs">
                Clear
              </Link>
            )}
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-xs text-ink-500">
            {total === 0
              ? "No matching entries"
              : `${total} ${total === 1 ? "entry" : "entries"}${
                  action || query ? " matching your filters" : ""
                }`}
          </p>
          <span className="badge">
            <ScrollText className="h-3 w-3" /> {store.kind === "mongo" ? "MongoDB" : "Local JSON"}
          </span>
        </div>

        {entries.length === 0 ? (
          <div className="card p-10 text-center">
            <ScrollText className="mx-auto h-6 w-6 text-ink-500" />
            <p className="mt-3 text-sm text-ink-300">Nothing logged yet.</p>
            <p className="mt-1 text-xs text-ink-500">
              Claims, transfers, configuration saves and other staff actions will appear here.
            </p>
          </div>
        ) : (
          <div className="card overflow-hidden">
            <div className="hidden grid-cols-[150px_minmax(0,160px)_minmax(0,1fr)] gap-3 border-b border-white/[0.07] px-4 py-2 text-[10px] font-medium uppercase tracking-wider text-ink-500 sm:grid">
              <span>When</span>
              <span>Staff member</span>
              <span>Action</span>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {entries.map((entry) => (
                <AuditRow key={entry.id} entry={entry} />
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-center">
          <Pagination page={page} totalPages={totalPages} basePath={basePath} />
        </div>
      </div>
    </AppShell>
  );
}
