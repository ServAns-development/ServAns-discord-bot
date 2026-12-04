import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  LifeBuoy,
  Ticket,
  Timer,
  TrendingUp,
  Trophy,
  UserCheck,
} from "lucide-react";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { computeStats, formatDuration } from "@shared/stats";
import { AppShell } from "@/components/app-shell";
import { PageHeader, StatCard } from "@/components/ui";
import { requireStats } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Statistics" };

export default async function StatsPage() {
  const user = await requireStats();
  const config = await readConfig();
  const store = getStore();
  await store.init();
  const tickets = await store.listTickets();
  const stats = computeStats(config, tickets);
  const peak = Math.max(1, ...stats.daily.map((day) => day.count));
  const categoryPeak = Math.max(1, ...stats.byCategory.map((entry) => entry.total));

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <div>
          <Link
            href="/tickets"
            className="inline-flex items-center gap-1.5 text-xs text-ink-400 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All tickets
          </Link>
          <div className="mt-3">
            <PageHeader
              eyebrow={config.appName}
              title="Statistics"
              description="Support performance and ticket volume. Visible to administrators and CEOs only."
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={Ticket}
            label="Total tickets"
            value={String(stats.total)}
            hint={`${stats.createdLast30} in the last 30 days`}
          />
          <StatCard
            icon={LifeBuoy}
            label="Open now"
            value={String(stats.open)}
            hint={`${stats.unclaimed} unclaimed`}
          />
          <StatCard
            icon={Clock}
            label="Avg first response"
            value={formatDuration(stats.avgFirstResponseMs)}
            hint="Opened → claimed"
          />
          <StatCard
            icon={Timer}
            label="Avg resolution"
            value={formatDuration(stats.avgResolutionMs)}
            hint="Opened → closed"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <section className="card p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-medium text-white">Ticket volume</h2>
                <p className="mt-0.5 text-xs text-ink-500">New tickets over the last 14 days</p>
              </div>
              <TrendingUp className="h-4 w-4 text-ink-500" />
            </div>
            <div className="mt-6 flex h-44 items-end gap-1.5">
              {stats.daily.map((day) => (
                <div key={day.date} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <span className="text-[10px] font-mono text-ink-500 opacity-0 transition-opacity group-hover:opacity-100">
                    {day.count}
                  </span>
                  <div
                    className="w-full rounded-t bg-gradient-to-t from-accent/40 to-accent transition-opacity group-hover:opacity-100"
                    style={{
                      height: `${Math.max(day.count === 0 ? 2 : 6, (day.count / peak) * 100)}%`,
                      opacity: day.count === 0 ? 0.18 : 0.85,
                    }}
                    title={`${day.date}: ${day.count} tickets`}
                  />
                  <span className="text-[9px] text-ink-600">
                    {new Date(`${day.date}T00:00:00Z`).toLocaleDateString("en-GB", {
                      day: "2-digit",
                      timeZone: "UTC",
                    })}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-3 text-[11px] text-ink-500">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {stats.createdLast7} opened this week
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-ink-500" />
                {stats.closed} closed all time
              </span>
            </div>
          </section>

          <section className="card p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-medium text-white">By category</h2>
                <p className="mt-0.5 text-xs text-ink-500">Where tickets come from</p>
              </div>
              <LifeBuoy className="h-4 w-4 text-ink-500" />
            </div>
            <div className="mt-5 space-y-4">
              {stats.byCategory.length === 0 && (
                <p className="text-xs text-ink-500">No categories configured yet.</p>
              )}
              {stats.byCategory.map((entry) => (
                <div key={entry.id}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="truncate text-ink-200">{entry.label}</span>
                    <span className="font-mono text-[11px] text-ink-500">
                      {entry.total} · {entry.open} open
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-accent/80"
                      style={{ width: `${Math.max(entry.total === 0 ? 0 : 4, (entry.total / categoryPeak) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-medium text-white">
                <Trophy className="h-4 w-4 text-amber-400" /> Most tickets handled
              </h2>
              <p className="mt-0.5 text-xs text-ink-500">
                Staff ranked by unique tickets claimed or closed.
              </p>
            </div>
            <span className="badge">
              <UserCheck className="h-3 w-3" /> {stats.byStaff.length} staff
            </span>
          </div>
          {stats.byStaff.length === 0 ? (
            <div className="p-8 text-center">
              <CheckCircle2 className="mx-auto h-6 w-6 text-ink-500" />
              <p className="mt-3 text-sm text-ink-300">No tickets handled yet.</p>
              <p className="mt-1 text-xs text-ink-500">
                As soon as someone claims a ticket, the leaderboard fills in.
              </p>
            </div>
          ) : (
            <div>
              <div className="hidden grid-cols-[48px_minmax(0,1fr)_100px_100px_100px] gap-3 border-b border-white/[0.05] px-5 py-2 text-[10px] font-medium uppercase tracking-wider text-ink-500 sm:grid">
                <span>Rank</span>
                <span>Staff member</span>
                <span className="text-right">Claimed</span>
                <span className="text-right">Closed</span>
                <span className="text-right">Handled</span>
              </div>
              <div className="divide-y divide-white/[0.05]">
                {stats.byStaff.map((entry, index) => (
                  <div
                    key={entry.id}
                    className="grid grid-cols-[28px_minmax(0,1fr)_repeat(3,56px)] items-center gap-2 px-4 py-3 sm:grid-cols-[48px_minmax(0,1fr)_100px_100px_100px] sm:gap-3 sm:px-5"
                  >
                    <span
                      className={`font-mono text-xs ${
                        index === 0 ? "text-amber-300" : index === 1 ? "text-ink-200" : index === 2 ? "text-amber-600" : "text-ink-500"
                      }`}
                    >
                      #{index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm text-white">{entry.name}</p>
                      <p className="truncate font-mono text-[10px] text-ink-600">{entry.id}</p>
                    </div>
                    <span className="text-right font-mono text-xs text-ink-300">{entry.claimed}</span>
                    <span className="text-right font-mono text-xs text-ink-300">{entry.closed}</span>
                    <span className="text-right font-mono text-xs font-medium text-white">
                      {entry.handled}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
