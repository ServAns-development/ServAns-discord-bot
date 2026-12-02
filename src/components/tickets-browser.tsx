"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Filter, Search, Ticket as TicketIcon } from "lucide-react";
import type { TicketCategory, TicketRecord } from "@shared/types";
import { ticketNumber, timeAgo } from "@/lib/format";
import { StatusBadge } from "@/components/ui";

type StatusFilter = "all" | "open" | "claimed" | "unclaimed" | "closed";

const STATUSES: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "claimed", label: "Claimed" },
  { value: "unclaimed", label: "Unclaimed" },
  { value: "closed", label: "Closed" },
];

export function TicketsBrowser({
  tickets,
  categories,
  currentUserId,
  staff = true,
}: {
  tickets: TicketRecord[];
  categories: TicketCategory[];
  currentUserId: string;
  staff?: boolean;
}) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [mine, setMine] = useState(false);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (status === "open" && ticket.status !== "open") return false;
      if (status === "closed" && ticket.status !== "closed") return false;
      if (status === "claimed" && !ticket.claimedBy) return false;
      if (status === "unclaimed" && (ticket.status !== "open" || ticket.claimedBy)) return false;
      if (category !== "all" && ticket.categoryId !== category) return false;
      if (mine && ticket.claimedBy !== currentUserId) return false;
      if (search) {
        const haystack = [
          ticketNumber(ticket.number),
          String(ticket.number),
          ticket.username,
          ticket.userId,
          ticket.categoryLabel,
          ticket.claimedByName ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
  }, [tickets, status, category, query, mine, currentUserId]);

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
            <button
              type="button"
              onClick={() => setMine((value) => !value)}
              className={`btn h-10 border px-3 text-xs ${
                mine
                  ? "border-accent/40 bg-accent/10 text-white"
                  : "border-white/10 bg-ink-850 text-ink-300 hover:text-white"
              } ${staff ? "" : "hidden"}`}
            >
              <Filter className="h-3.5 w-3.5" />
              Claimed by me
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="segmented">
            {STATUSES.filter((entry) => staff || entry.value === "all" || entry.value === "open" || entry.value === "closed").map((entry) => (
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
              ? "Open the container editor to publish the panel, then tickets will appear here."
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
            {filtered.map((ticket) => (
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
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70" />
                    <span className="truncate text-sm text-white">{ticket.categoryLabel}</span>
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
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
