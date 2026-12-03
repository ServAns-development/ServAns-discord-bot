"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Search, Ticket as TicketIcon } from "lucide-react";
import type { TicketCategory, TicketRecord, TicketTag } from "@shared/types";
import { ticketNumber, timeAgo } from "@/lib/format";
import { StatusBadge } from "@/components/ui";
import { Pagination } from "@/components/pagination";

type StatusFilter = "all" | "unclaimed" | "claimed" | "yours";

const PAGE_SIZE = 10;

function chipStyle(color: string): React.CSSProperties {
  return {
    backgroundColor: `${color}22`,
    borderColor: `${color}55`,
    color,
  };
}

const STATUSES: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unclaimed", label: "Unclaimed" },
  { value: "claimed", label: "Claimed" },
  { value: "yours", label: "Yours" },
];

export function TicketsBrowser({
  tickets,
  categories,
  tags = [],
  currentUserId,
  staff = true,
}: {
  tickets: TicketRecord[];
  categories: TicketCategory[];
  tags?: TicketTag[];
  currentUserId: string;
  staff?: boolean;
}) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const tagById = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags]);

  // Any filter change puts the list back on the first page.
  useEffect(() => {
    setPage(1);
  }, [status, category, tagFilter, query]);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (ticket.status !== "open") return false;
      if (status === "claimed" && !ticket.claimedBy) return false;
      if (status === "unclaimed" && ticket.claimedBy) return false;
      if (status === "yours") {
        const yours = staff ? ticket.claimedBy === currentUserId : ticket.userId === currentUserId;
        if (!yours) return false;
      }
      if (category !== "all" && ticket.categoryId !== category) return false;
      if (tagFilter !== "all" && !(ticket.tags ?? []).includes(tagFilter)) return false;
      if (search) {
        const haystack = [
          ticketNumber(ticket.number),
          String(ticket.number),
          ticket.username,
          ticket.userId,
          ticket.categoryLabel,
          ticket.claimedByName ?? "",
          ...(ticket.tags ?? []).map((id) => tagById.get(id)?.label ?? id),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
  }, [tickets, status, category, tagFilter, query, currentUserId, staff, tagById]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="card p-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
            <input
              className="input pl-9"
              placeholder="Search by number, user, category or claimer…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="select w-auto min-w-[170px]"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="Filter by category"
            >
              <option value="all">Every category</option>
              {categories.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
            {tags.length > 0 && (
              <select
                className="select w-auto min-w-[150px]"
                value={tagFilter}
                onChange={(event) => setTagFilter(event.target.value)}
                aria-label="Filter by tag"
              >
                <option value="all">Every tag</option>
                {tags.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="segmented">
            {STATUSES.map((entry) => (
              <button
                key={entry.value}
                type="button"
                onClick={() => setStatus(entry.value)}
                className={`segmented-item ${status === entry.value ? "segmented-item-active" : ""}`}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-ink-500">
            {filtered.length} of {tickets.length} tickets
          </span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <TicketIcon className="mx-auto h-6 w-6 text-ink-500" />
          <p className="mt-3 text-sm text-ink-300">No tickets match this view.</p>
          <p className="mt-1 text-xs text-ink-500">
            {tickets.length === 0
              ? staff
                ? "Open the container editor to publish the panel, then tickets will appear here."
                : "You have no open tickets right now."
              : "Try clearing the filters or searching for something else."}
          </p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-[80px_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_150px_120px] gap-3 border-b border-white/[0.07] px-4 py-2.5 text-[10px] font-medium uppercase tracking-wider text-ink-500 lg:grid">
            <span>Ticket</span>
            <span>Category</span>
            <span>Opened by</span>
            <span>Claimed by</span>
            <span>Status</span>
            <span className="text-right">Created</span>
          </div>
          <div className="divide-y divide-white/[0.05]">
            {visible.map((ticket) => {
              const ticketTags = (ticket.tags ?? [])
                .map((id) => tagById.get(id))
                .filter((tag): tag is TicketTag => Boolean(tag));
              return (
                <Link
                  key={ticket.id}
                  href={`/tickets/${ticket.id}`}
                  className="block px-4 py-3 transition-colors hover:bg-white/[0.025]"
                >
                  <div className="grid gap-2 lg:grid-cols-[80px_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_150px_120px] lg:items-center lg:gap-3">
                    <div className="flex items-center justify-between gap-2 lg:block">
                      <span className="font-mono text-xs text-ink-300">
                        {ticketNumber(ticket.number)}
                      </span>
                      <span className="lg:hidden">
                        <StatusBadge status={ticket.status} claimed={Boolean(ticket.claimedBy)} />
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70" />
                        <span className="truncate text-sm text-white">{ticket.categoryLabel}</span>
                      </div>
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
                    <div className="min-w-0">
                      <span className="truncate text-xs text-ink-300">{ticket.username}</span>
                      <span className="ml-2 font-mono text-[10px] text-ink-600 lg:hidden">
                        {ticket.userId}
                      </span>
                    </div>
                    <span className="truncate text-xs text-ink-400">
                      {ticket.claimedByName || <span className="text-ink-600">Unclaimed</span>}
                    </span>
                    <span className="hidden lg:block">
                      <StatusBadge status={ticket.status} claimed={Boolean(ticket.claimedBy)} />
                    </span>
                    <span
                      className="text-left font-mono text-[11px] text-ink-500 lg:text-right"
                      suppressHydrationWarning
                    >
                      {timeAgo(ticket.createdAt)}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-3">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-500">
                Showing {start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} of{" "}
                {filtered.length}
              </span>
              <Pagination page={currentPage} totalPages={totalPages} onChange={setPage} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
