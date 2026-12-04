import type { BotConfig, CategoryStat, StaffStat, Stats, TicketRecord } from "./types";

const DAY = 24 * 60 * 60 * 1000;

function average(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

function dayKey(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function computeStats(config: BotConfig, tickets: TicketRecord[]): Stats {
  const now = Date.now();
  const currentlyOpen = tickets.filter((ticket) => ticket.status === "open");
  const closed = tickets.filter((ticket) => ticket.status === "closed");

  const firstResponses = tickets
    .filter((ticket) => ticket.firstResponseAt && ticket.firstResponseAt >= ticket.createdAt)
    .map((ticket) => (ticket.firstResponseAt as number) - ticket.createdAt);
  const resolutions = closed
    .filter((ticket) => ticket.closedAt && ticket.closedAt >= ticket.createdAt)
    .map((ticket) => (ticket.closedAt as number) - ticket.createdAt);

  const categoryMap = new Map<string, CategoryStat>();
  for (const category of config.tickets.categories) {
    categoryMap.set(category.id, {
      id: category.id,
      label: category.label,
      total: 0,
      open: 0,
      closed: 0,
    });
  }
  for (const ticket of tickets) {
    const entry =
      categoryMap.get(ticket.categoryId) ??
      {
        id: ticket.categoryId,
        label: ticket.categoryLabel,
        total: 0,
        open: 0,
        closed: 0,
      };
    entry.total += 1;
    if (ticket.status === "open") {
      entry.open += 1;
    } else {
      entry.closed += 1;
    }
    categoryMap.set(ticket.categoryId, entry);
  }

  type StaffBucket = {
    id: string;
    name: string;
    claimed: number;
    closed: number;
    handled: Set<string>;
  };
  const staff = new Map<string, StaffBucket>();
  const bucket = (id: string, name: string): StaffBucket => {
    let entry = staff.get(id);
    if (!entry) {
      entry = { id, name, claimed: 0, closed: 0, handled: new Set() };
      staff.set(id, entry);
    }
    if (name && name !== "Unknown") {
      entry.name = name;
    }
    return entry;
  };
  for (const ticket of tickets) {
    // Staff stats measure work done for other people. If the person who opened
    // the ticket also claimed or closed it, that is self-service, not handling.
    if (ticket.claimedBy && ticket.claimedBy !== ticket.userId) {
      const entry = bucket(ticket.claimedBy, ticket.claimedByName || "Unknown");
      entry.claimed += 1;
      entry.handled.add(ticket.id);
    }
    if (ticket.closedBy && ticket.closedBy !== ticket.userId) {
      const entry = bucket(ticket.closedBy, ticket.closedByName || "Unknown");
      entry.closed += 1;
      entry.handled.add(ticket.id);
    }
  }
  const byStaff: StaffStat[] = Array.from(staff.values())
    .map((entry) => ({
      id: entry.id,
      name: entry.name,
      claimed: entry.claimed,
      closed: entry.closed,
      handled: entry.handled.size,
    }))
    .sort((a, b) => b.handled - a.handled || b.closed - a.closed || a.name.localeCompare(b.name));

  const daily: { date: string; count: number }[] = [];
  for (let index = 13; index >= 0; index -= 1) {
    const date = new Date(now - index * DAY);
    daily.push({ date: dayKey(date.getTime()), count: 0 });
  }
  const dailyIndex = new Map(daily.map((entry, index) => [entry.date, index]));
  for (const ticket of tickets) {
    const index = dailyIndex.get(dayKey(ticket.createdAt));
    if (index !== undefined) {
      daily[index].count += 1;
    }
  }

  return {
    total: tickets.length,
    open: currentlyOpen.length,
    closed: closed.length,
    claimed: tickets.filter((ticket) => Boolean(ticket.claimedBy)).length,
    unclaimed: currentlyOpen.filter((ticket) => !ticket.claimedBy).length,
    awaitingFirstResponse: currentlyOpen.filter((ticket) => !ticket.firstResponseAt).length,
    avgFirstResponseMs: average(firstResponses),
    avgResolutionMs: average(resolutions),
    createdLast7: tickets.filter((ticket) => ticket.createdAt >= now - 7 * DAY).length,
    createdLast30: tickets.filter((ticket) => ticket.createdAt >= now - 30 * DAY).length,
    byCategory: Array.from(categoryMap.values()).sort((a, b) => b.total - a.total),
    byStaff,
    daily,
  };
}

export function formatDuration(ms: number | null): string {
  if (ms === null) {
    return "—";
  }
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) {
    return rest ? `${hours}h ${rest}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remaining = hours % 24;
  return remaining ? `${days}d ${remaining}h` : `${days}d`;
}
