import Link from "next/link";
import {
  BarChart3,
  Clock,
  LayoutTemplate,
  LifeBuoy,
  Settings2,
  Ticket,
  UserCheck,
} from "lucide-react";
import { readConfig } from "@shared/config";
import { getStore, isTicketUnread } from "@shared/store";
import { computeStats, formatDuration } from "@shared/stats";
import { AppShell } from "@/components/app-shell";
import { PageHeader, StatCard } from "@/components/ui";
import { TicketsBrowser } from "@/components/tickets-browser";
import { requireTickets } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tickets" };

export default async function TicketsPage() {
  const user = await requireTickets();
  const config = await readConfig();
  const store = getStore();
  await store.init();
  const allTickets = await store.listTickets();
  const staff = user.access.canUseTickets;
  // Closed conversations live on the Transcripts page (staff only) so the
  // Tickets list stays focused on conversations that still need attention.
  const openTickets = allTickets.filter((ticket) => ticket.status === "open");
  const tickets = staff ? openTickets : openTickets.filter((ticket) => ticket.userId === user.id);
  const stats = staff ? computeStats(config, allTickets) : null;
  const readAt = staff ? await store.listReadAt(user.id, tickets.map((ticket) => ticket.id)) : {};
  const unread = staff
    ? Object.fromEntries(
        tickets.map((ticket) => [
          ticket.id,
          isTicketUnread(ticket, readAt[ticket.id], user.id),
        ]),
      )
    : {};

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <PageHeader
          eyebrow={config.appName}
          title={staff ? "Tickets" : "My tickets"}
          description={
            staff
              ? "Every open support ticket. Claim a ticket to take ownership, then reply from this dashboard — the person who opened it chats in the private Discord thread."
              : "Your open support conversations. Open a ticket from the Discord panel, then chat with the team in the private thread or right here."
          }
          actions={
            <>
              {staff && user.access.canViewStats && (
                <Link href="/tickets/stats" className="btn-secondary">
                  <BarChart3 className="h-4 w-4" /> Statistics
                </Link>
              )}
              {user.access.canEdit && (
                <>
                  <Link href="/config" className="btn-secondary">
                    <Settings2 className="h-4 w-4" /> Config manager
                  </Link>
                  <Link href="/editor" className="btn-primary">
                    <LayoutTemplate className="h-4 w-4" /> Container editor
                  </Link>
                </>
              )}
            </>
          }
        />

        {staff && stats && user.access.canViewStats && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={LifeBuoy}
              label="Open tickets"
              value={String(stats.open)}
              hint={`${stats.unclaimed} unclaimed`}
            />
            <StatCard
              icon={Clock}
              label="Avg first response"
              value={formatDuration(stats.avgFirstResponseMs)}
              hint="Time to claim"
            />
            <StatCard
              icon={UserCheck}
              label="Claimed all time"
              value={String(stats.claimed)}
              hint={`${stats.total} tickets in total`}
            />
            <StatCard
              icon={Ticket}
              label="Opened this week"
              value={String(stats.createdLast7)}
              hint={`${stats.createdLast30} in the last 30 days`}
            />
          </div>
        )}

        <TicketsBrowser
          tickets={tickets}
          categories={config.tickets.categories}
          tags={config.tickets.tags}
          unread={unread}
          currentUserId={user.id}
          staff={staff}
        />
      </div>
    </AppShell>
  );
}
