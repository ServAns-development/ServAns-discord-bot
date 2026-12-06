"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Crown, Hash, Search, Tags, Ticket as TicketIcon, UserCheck, UserRound } from "lucide-react";
import type { TicketCategory, TicketRecord, TicketTag } from "@shared/types";
import { ticketNumber, timeAgo } from "@/lib/format";
import { StatusBadge } from "@/components/ui";
import { Pagination } from "@/components/pagination";

type StatusFilter = "all" | "unclaimed" | "claimed" | "awaiting" | "yours";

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
  { value: "awaiting", label: "Awaiting user" },
  { value: "yours", label: "Yours" },
];

export function TicketsBrowser({
  tickets,
  categories,
  tags = [],
  unread = {},
  currentUserId,
  staff = true,
}: {
  tickets: TicketRecord[];
  categories: TicketCategory[];
  tags?: TicketTag[];
  unread?: Record<string, boolean>;
  currentUserId: string;
  staff?: boolean;
}) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("all");
  const [tagFilters, setTagFilters] = useState<string[]>([]);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [openedBy, setOpenedBy] = useState("");
  const [claimedBy, setClaimedBy] = useState("");
  const [ticketId, setTicketId] = useState("");
  const [page, setPage] = useState(1);
  const tagById = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags]);
  const tagFilterKey = tagFilters.join("|");
  const hasFilters =
    status !== "all" ||
    category !== "all" ||
    tagFilters.length > 0 ||
    query.trim().length > 0 ||
    openedBy.trim().length > 0 ||
    claimedBy.trim().length > 0 ||
    ticketId.trim().length > 0;

  // Any filter change puts the list back on the first page.
  useEffect(() => {
    setPage(1);
  }, [status, category, tagFilterKey, query, openedBy, claimedBy, ticketId]);

  function resetFilters() {
    setStatus("all");
    setCategory("all");
    setTagFilters([]);
    setQuery("");
    setOpenedBy("");
    setClaimedBy("");
    setTicketId("");
  }

  function toggleTag(id: string) {
    setTagFilters((previous) =>
      previous.includes(id) ? previous.filter((entry) => entry !== id) : [...previous, id],
    );
  }

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    const matched = tickets.filter((ticket) => {
      if (ticket.status !== "open") return false;
      if (status === "claimed" && !ticket.claimedBy) return false;
      if (status === "unclaimed" && ticket.claimedBy) return false;
      if (status === "awaiting" && !ticket.awaitingUser) return false;
      if (status === "yours") {
        const yours = staff ? ticket.claimedBy === currentUserId : ticket.userId === currentUserId;
        if (!yours) return false;
      }
      if (category !== "all" && ticket.categoryId !== category) return false;
      if (
        tagFilters.length > 0 &&
        !(ticket.tags ?? []).some((tag) => tagFilters.includes(tag))
      ) {
        return false;
      }
      const opened = openedBy.trim();
      if (opened && ticket.userId !== opened) return false;
      const claimed = claimedBy.trim();
      if (claimed && ticket.claimedBy !== claimed) return false;
      const idNeedle = ticketId.trim().toLowerCase();
      if (idNeedle) {
        const number = ticketNumber(ticket.number).toLowerCase();
        if (!ticket.id.toLowerCase().includes(idNeedle) && !number.includes(idNeedle)) {
          return false;
        }
      }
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
    // Premium-priority tickets float above standard tickets. Within each group
    // the newest ticket stays first.
    return matched.sort((a, b) => {
      const aPremium = a.priority === "premium" ? 1 : 0;
      const bPremium = b.priority === "premium" ? 1 : 0;
      return bPremium - aPremium || b.createdAt - a.createdAt;
    });
  }, [tickets, status, category, tagFilters, query, openedBy, claimedBy, ticketId, currentUserId, staff, tagById]);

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
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setTagMenuOpen((open) => !open)}
                  className="select flex w-auto min-w-[150px] items-center gap-2 text-left"
                  aria-haspopup="true"
                  aria-expanded={tagMenuOpen}
                >
                  <Tags className="h-3.5 w-3.5 shrink-0 text-ink-500" />
                  <span className="flex-1 truncate">
                    {tagFilters.length === 0
                      ? "Every tag"
                      : tagFilters.length === 1
                        ? (tagById.get(tagFilters[0])?.label ?? "1 tag")
                        : `${tagFilters.length} tags`}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-500" />
                </button>
                {tagMenuOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="Close tag filter"
                      className="fixed inset-0 z-10 cursor-default"
                      onClick={() => setTagMenuOpen(false)}
                    />
                    <div className="absolute right-0 z-20 mt-1 w-60 overflow-hidden rounded-lg border border-white/10 bg-ink-900 shadow-2xl">
                      <p className="border-b border-white/[0.07] px-3 py-2 text-[10px] font-medium uppercase tracking-wider text-ink-500">
                        Filter by tags
                      </p>
                      <div className="max-h-56 overflow-y-auto p-1">
                        {tags.map((tag) => {
                          const active = tagFilters.includes(tag.id);
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={() => toggleTag(tag.id)}
                              className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors ${
                                active
                                  ? "bg-white/[0.08] text-white"
                                  : "text-ink-300 hover:bg-white/[0.05]"
                              }`}
                            >
                              <span
                                className={`grid h-3.5 w-3.5 shrink-0 place-items-center rounded border ${
                                  active
                                    ? "border-accent bg-accent text-black"
                                    : "border-white/20"
                                }`}
                              >
                                {active && <Check className="h-2.5 w-2.5" />}
                              </span>
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: tag.color }}
                              />
                              <span className="truncate">{tag.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between border-t border-white/[0.07] px-2 py-1.5">
                        <button
                          type="button"
                          onClick={() => setTagFilters([])}
                          disabled={tagFilters.length === 0}
                          className="btn-ghost h-6 px-2 text-[10px]"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => setTagMenuOpen(false)}
                          className="btn-ghost h-6 px-2 text-[10px]"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-500" />
            <input
              className="input pl-9 text-xs"
              placeholder="Opened by user ID"
              value={openedBy}
              onChange={(event) => setOpenedBy(event.target.value)}
              aria-label="Filter by opener user ID"
              spellCheck={false}
            />
          </div>
          <div className="relative">
            <UserCheck className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-500" />
            <input
              className="input pl-9 text-xs"
              placeholder="Claimed by user ID"
              value={claimedBy}
              onChange={(event) => setClaimedBy(event.target.value)}
              aria-label="Filter by claimer user ID"
              spellCheck={false}
            />
          </div>
          <div className="relative">
            <Hash className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-500" />
            <input
              className="input pl-9 text-xs"
              placeholder="Ticket ID or number"
              value={ticketId}
              onChange={(event) => setTicketId(event.target.value)}
              aria-label="Filter by ticket ID or number"
              spellCheck={false}
            />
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
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="btn-ghost h-7 px-2 text-[11px]"
            >
              Reset filters
            </button>
          )}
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
              const premium = ticket.priority === "premium";
              return (
                <Link
                  key={ticket.id}
                  href={`/tickets/${ticket.id}`}
                  className={`relative block px-4 py-3 transition-colors hover:bg-white/[0.025] ${
                    premium ? "bg-amber-400/[0.045] hover:bg-amber-400/[0.07]" : ""
                  }`}
                >
                  {premium && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-0.5 bg-amber-400/60"
                    />
                  )}
                  <div className="grid gap-2 lg:grid-cols-[80px_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_150px_120px] lg:items-center lg:gap-3">
                    <div className="flex items-center justify-between gap-2 lg:block">
                      <div className="flex items-center gap-2">
                        {unread[ticket.id] && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent shadow-[0_0_6px] shadow-accent/60"
                            title="Unread activity"
                            aria-label="Unread activity"
                          />
                        )}
                        <span className="font-mono text-xs text-ink-300">
                          {ticketNumber(ticket.number)}
                        </span>
                        {unread[ticket.id] && (
                          <span className="badge border-accent/20 bg-accent/10 text-accent">
                            New
                          </span>
                        )}
                        {premium && (
                          <span
                            className="badge border-amber-400/25 bg-amber-400/10 text-amber-300 lg:hidden"
                            title="Premium priority support"
                          >
                            <Crown className="h-2.5 w-2.5" />
                            Premium
                          </span>
                        )}
                      </div>
                      <span className="lg:hidden">
                        <StatusBadge
                          status={ticket.status}
                          claimed={Boolean(ticket.claimedBy)}
                          awaitingUser={ticket.awaitingUser}
                        />
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70" />
                        <span className="min-w-0 truncate text-sm text-white">
                          {ticket.categoryLabel}
                        </span>
                        {premium && (
                          <span
                            className="badge hidden shrink-0 whitespace-nowrap border-amber-400/25 bg-amber-400/10 text-amber-300 lg:inline-flex"
                            title="Premium priority support"
                          >
                            <Crown className="h-2.5 w-2.5" />
                            Premium
                          </span>
                        )}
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
                      <span className="block truncate text-xs text-ink-300">{ticket.username}</span>
                    </div>
                    <span className="truncate text-xs text-ink-400">
                      {ticket.claimedByName || <span className="text-ink-600">Unclaimed</span>}
                    </span>
                    <span className="hidden lg:block">
                      <StatusBadge
                        status={ticket.status}
                        claimed={Boolean(ticket.claimedBy)}
                        awaitingUser={ticket.awaitingUser}
                      />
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
