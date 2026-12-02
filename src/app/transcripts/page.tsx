import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { AppShell } from "@/components/app-shell";
import { PageHeader } from "@/components/ui";
import { formatDate, ticketNumber } from "@/lib/format";
import { requireTicketStaff } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Transcripts" };

export default async function TranscriptsPage() {
  const user = await requireTicketStaff();
  const config = await readConfig();
  const store = getStore();
  await store.init();
  const tickets = (await store.listTickets()).filter((ticket) => ticket.hasTranscript);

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
            <div className="hidden grid-cols-[90px_minmax(0,1.2fr)_minmax(0,1fr)_120px_170px_110px] gap-3 border-b border-white/[0.07] px-4 py-2.5 text-[10px] font-medium uppercase tracking-wider text-ink-500 lg:grid">
              <span>Ticket</span>
              <span>Category</span>
              <span>Opened by</span>
              <span>Messages</span>
              <span>Closed</span>
              <span className="text-right">Transcript</span>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {tickets.map((ticket) => (
                <div
                  key={ticket.id}
                  className="grid gap-2 px-4 py-3 lg:grid-cols-[90px_minmax(0,1.2fr)_minmax(0,1fr)_120px_170px_110px] lg:items-center lg:gap-3"
                >
                  <Link
                    href={`/tickets/${ticket.id}`}
                    className="font-mono text-xs text-ink-300 hover:text-white"
                  >
                    {ticketNumber(ticket.number)}
                  </Link>
                  <Link href={`/tickets/${ticket.id}`} className="truncate text-sm text-white">
                    {ticket.categoryLabel}
                  </Link>
                  <span className="truncate text-xs text-ink-300">{ticket.username}</span>
                  <span className="text-xs text-ink-400">{ticket.messageCount}</span>
                  <span className="text-xs text-ink-400">
                    {ticket.closedAt ? formatDate(ticket.closedAt) : "—"}
                  </span>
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
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
