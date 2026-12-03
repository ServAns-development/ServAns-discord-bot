import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import type { TicketTag } from "@shared/types";
import { AppShell } from "@/components/app-shell";
import { Pagination } from "@/components/pagination";
import { PageHeader } from "@/components/ui";
import { formatDate, ticketNumber } from "@/lib/format";
import { requireTicketStaff } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Transcripts" };

const PAGE_SIZE = 15;

function chipStyle(color: string): React.CSSProperties {
  return {
    backgroundColor: `${color}22`,
    borderColor: `${color}55`,
    color,
  };
}

export default async function TranscriptsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const user = await requireTicketStaff();
  const config = await readConfig();
  const store = getStore();
  await store.init();

  const rawPage = (await searchParams)?.page;
  const requested = Number.parseInt(Array.isArray(rawPage) ? (rawPage[0] ?? "") : (rawPage ?? ""), 10);
  const total = await store.countTickets({ hasTranscript: true });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), totalPages) : 1;
  const offset = (page - 1) * PAGE_SIZE;
  const tickets = await store.listTicketsPage({
    hasTranscript: true,
    limit: PAGE_SIZE,
    offset,
  });
  const tagById = new Map(config.tickets.tags.map((tag) => [tag.id, tag]));

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <PageHeader
          eyebrow={config.appName}
          title="Transcripts"
          description="Every closed ticket with a saved conversation. Open one to read it here or download the HTML."
        />

        {tickets.length === 0 ? (
          <div className="card p-10 text-center">
            <FileText className="mx-auto h-6 w-6 text-ink-500" />
            <p className="mt-3 text-sm text-ink-300">No transcripts yet.</p>
            <p className="mt-1 text-xs text-ink-500">
              A transcript is saved automatically when a ticket is closed.
            </p>
          </div>
        ) : (
          <div className="card overflow-hidden">
            <div className="hidden grid-cols-[80px_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_80px_180px_110px] gap-3 border-b border-white/[0.07] px-4 py-2.5 text-[10px] font-medium uppercase tracking-wider text-ink-500 lg:grid">
              <span>Ticket</span>
              <span>Category</span>
              <span>Opened by</span>
              <span>Claimed by</span>
              <span>Messages</span>
              <span>Closed</span>
              <span className="text-right">Transcript</span>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {tickets.map((ticket) => {
                const ticketTags = (ticket.tags ?? [])
                  .map((id) => tagById.get(id))
                  .filter((tag): tag is TicketTag => Boolean(tag));
                return (
                  <div
                    key={ticket.id}
                    className="grid gap-2 px-4 py-3 lg:grid-cols-[80px_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_80px_180px_110px] lg:items-center lg:gap-3"
                  >
                    <Link
                      href={`/tickets/${ticket.id}`}
                      className="font-mono text-xs text-ink-300 hover:text-white"
                    >
                      {ticketNumber(ticket.number)}
                    </Link>
                    <div className="min-w-0">
                      <Link
                        href={`/tickets/${ticket.id}`}
                        className="block truncate text-sm text-white"
                      >
                        {ticket.categoryLabel}
                      </Link>
                      {ticketTags.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {ticketTags.map((tag) => (
                            <span
                              key={tag.id}
                              className="rounded-full border px-1.5 py-0.5 text-[9px] font-medium"
                              style={chipStyle(tag.color)}
                            >
                              {tag.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="truncate text-xs text-ink-300">{ticket.username}</span>
                    <span className="truncate text-xs text-ink-400">
                      {ticket.claimedByName || <span className="text-ink-600">Unclaimed</span>}
                    </span>
                    <span className="text-xs text-ink-400">{ticket.messageCount}</span>
                    <div className="min-w-0 text-xs text-ink-400">
                      <span>{ticket.closedAt ? formatDate(ticket.closedAt) : "—"}</span>
                      {ticket.closeReason && (
                        <span
                          className="mt-0.5 block truncate text-[10px] text-ink-500"
                          title={ticket.closeReason}
                        >
                          Reason: {ticket.closeReason}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2 lg:justify-end">
                      <Link
                        href={`/tickets/${ticket.id}`}
                        className="btn-secondary h-7 px-2.5 text-[11px]"
                      >
                        <FileText className="h-3 w-3" /> View
                      </Link>
                      <a
                        href={`/api/tickets/${ticket.id}/transcript`}
                        className="btn-ghost h-7 px-2 text-[11px]"
                        title="Download HTML"
                      >
                        <Download className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-3">
                <span className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
                  Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total} transcripts
                </span>
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  basePath="/transcripts?page="
                />
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
