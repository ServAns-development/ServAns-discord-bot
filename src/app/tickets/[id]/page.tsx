import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  Crown,
  Download,
  ExternalLink,
  BellRing,
  Hash,
  Hourglass,
  Lock,
  MessageSquare,
  User,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { canStaffReply, staffRank, storedStaffRank } from "@shared/access";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { formatDuration } from "@shared/stats";
import { buildTranscriptHtml } from "@shared/transcript";
import { AppShell } from "@/components/app-shell";
import { StatusBadge } from "@/components/ui";
import { TicketActions } from "@/components/ticket-actions";
import { TicketChat, type ChatMember } from "@/components/ticket-chat";
import { TicketTags } from "@/components/ticket-tags";
import { formatDate, ticketNumber } from "@/lib/format";
import { guildChannels, resolveMemberNames } from "@/lib/guild-lookup";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";

function DetailRow({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof User;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 border-t border-white/[0.06] py-2.5 first:border-t-0 first:pt-0 last:pb-0">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-500" />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-medium uppercase tracking-wider text-ink-500">{label}</p>
        <div className="mt-0.5 text-xs text-ink-200">{children}</div>
      </div>
    </div>
  );
}

export default async function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSession();
  const { id } = await params;
  const store = getStore();
  const ticket = await store.getTicket(id);
  if (!ticket) {
    notFound();
  }
  const staff = user.access.canUseTickets;
  const owner = ticket.userId === user.id;
  if (!staff && !owner) {
    notFound();
  }

  const config = await readConfig();
  const storedMessages = await store.listMessages(ticket.id);
  // Internal notes are staff-only. The opener never receives them in the chat
  // view, transcript iframe or downloaded HTML.
  const messages = staff
    ? storedMessages
    : storedMessages.filter((message) => !message.internal);
  const storedTranscript = ticket.hasTranscript ? await store.getTranscript(ticket.id) : null;
  // Rebuild from the stored messages so older transcripts also pick up newer
  // metadata such as the claimer, tags and close reason.
  const transcript =
    storedTranscript && storedMessages.length > 0
      ? buildTranscriptHtml(config, ticket, messages)
      : storedTranscript;

  if (staff && ticket.status === "open") {
    await store
      .markTicketRead(ticket.id, user.id)
      .catch((error) => console.error("[tickets] Could not mark the ticket as read:", error));
  }

  // Friendly names for @/# tokens in stored messages. Every author is known,
  // plus the opener/claimer/current viewer; other mentioned members fall back
  // to a generic label until they show up in the conversation.
  const mentionNames: Record<string, string> = {};
  for (const message of messages) {
    mentionNames[message.authorId] = message.authorName;
  }
  mentionNames[ticket.userId] = ticket.username;
  if (ticket.claimedBy) {
    mentionNames[ticket.claimedBy] = ticket.claimedByName ?? "Staff";
  }
  mentionNames[user.id] = user.displayName;

  const calledUserIds = Array.from(new Set(ticket.calledUserIds ?? []));
  const unknownMentionIds = new Set<string>();
  for (const message of messages) {
    for (const match of message.content.matchAll(/<@!?(\d+)>/g)) {
      if (!mentionNames[match[1]]) {
        unknownMentionIds.add(match[1]);
      }
    }
  }
  for (const calledId of calledUserIds) {
    if (!mentionNames[calledId]) {
      unknownMentionIds.add(calledId);
    }
  }
  if (unknownMentionIds.size > 0) {
    Object.assign(mentionNames, await resolveMemberNames(config, [...unknownMentionIds]));
  }

  const participants: ChatMember[] = [];
  const participantIds = new Set<string>();
  const candidateParticipants: ChatMember[] = [
    { id: ticket.userId, name: ticket.username, username: ticket.username },
    ...(ticket.claimedBy
      ? [{ id: ticket.claimedBy, name: ticket.claimedByName ?? "Staff" }]
      : []),
    ...calledUserIds.map((id) => ({ id, name: mentionNames[id] ?? "Staff" })),
    { id: user.id, name: user.displayName, username: user.username },
  ];
  for (const participant of candidateParticipants) {
    if (!participantIds.has(participant.id)) {
      participantIds.add(participant.id);
      participants.push(participant);
    }
  }

  const mentionedChannelIds = new Set<string>();
  for (const message of messages) {
    for (const match of message.content.matchAll(/<#(\d+)>/g)) {
      mentionedChannelIds.add(match[1]);
    }
  }
  const channelNames: Record<string, string> = {};
  if (mentionedChannelIds.size > 0) {
    try {
      for (const channel of await guildChannels(config)) {
        if (mentionedChannelIds.has(channel.id)) {
          channelNames[channel.id] = channel.name;
        }
      }
    } catch (error) {
      console.error("[tickets] Could not resolve channel mentions:", error);
    }
  }

  const canStaffAct = staff && canStaffReply(ticket, user.id, user.roles, config);
  // Managing the claim (call / request close / release) belongs to the claimer
  // or a strictly higher-ranked staff member. Called-in helpers can reply but
  // do not get the management buttons.
  const canManage =
    staff &&
    (!ticket.claimedBy ||
      ticket.claimedBy === user.id ||
      staffRank(user.roles, config) > storedStaffRank(ticket.claimedByRank));
  const canPost = owner || canStaffAct;
  const canClose = (owner && config.tickets.allowUserClose) || canStaffAct;
  // The opener, the claimer and anyone pulled in with "Call for help" are
  // members of the private Discord thread.
  const canUseThread =
    owner || ticket.claimedBy === user.id || calledUserIds.includes(user.id);
  const threadUrl =
    ticket.status === "open" && config.guildId && canUseThread
      ? `https://discord.com/channels/${config.guildId}/${ticket.channelId}`
      : null;
  const lockedReason =
    ticket.status === "open" && !canPost
      ? ticket.claimedBy
        ? `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can reply.`
        : "You cannot reply to this ticket."
      : null;

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <div>
          <Link
            href="/tickets"
            className="inline-flex items-center gap-1.5 text-xs text-ink-400 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {staff ? "All tickets" : "My tickets"}
          </Link>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-mono text-xs text-ink-500">{ticketNumber(ticket.number)}</p>
                <StatusBadge
                  status={ticket.status}
                  claimed={Boolean(ticket.claimedBy)}
                  awaitingUser={ticket.awaitingUser}
                />
                {ticket.priority === "premium" && (
                  <span className="badge border-amber-400/25 bg-amber-400/10 text-amber-300">
                    <Crown className="h-3 w-3" /> Premium priority
                  </span>
                )}
              </div>
              <h1 className="mt-1 text-xl font-semibold tracking-tight text-white sm:text-2xl">
                {ticket.categoryLabel}
              </h1>
              <p className="mt-1 text-sm text-ink-400">
                Opened by <span className="text-ink-200">{ticket.username}</span> ·{" "}
                <span className="break-all font-mono text-xs">{ticket.userId}</span>
              </p>
            </div>
            {ticket.status === "open" && (staff || config.tickets.allowUserClose) && (
              <TicketActions
                ticketId={ticket.id}
                status={ticket.status}
                claimedBy={ticket.claimedBy}
                claimedByName={ticket.claimedByName}
                claimedByRank={storedStaffRank(ticket.claimedByRank)}
                awaitingUser={ticket.awaitingUser ?? false}
                calledMembers={calledUserIds.map((id) => ({
                  id,
                  name: mentionNames[id] ?? "Staff",
                }))}
                currentUserId={user.id}
                canClaim={staff}
                canClose={canClose}
                canManage={canManage}
              />
            )}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4">
            {ticket.status === "open" ? (
              <TicketChat
                ticketId={ticket.id}
                messages={messages}
                canPost={canPost}
                closed={false}
                lockedReason={lockedReason}
                participants={participants}
                mentionNames={mentionNames}
                channelNames={channelNames}
                closeRequest={ticket.closeRequest}
                canNote={staff && ticket.userId !== user.id}
                snippets={staff ? config.tickets.snippets : []}
                canClaim={staff}
                canManage={canManage}
                canClose={canClose}
                canRequestClose={canManage}
                canCall={canManage}
                canTag={staff}
                claimedBy={ticket.claimedBy}
                claimedByRank={storedStaffRank(ticket.claimedByRank)}
                awaitingUser={ticket.awaitingUser ?? false}
                calledMembers={calledUserIds.map((id) => ({
                  id,
                  name: mentionNames[id] ?? "Staff",
                }))}
                tags={config.tickets.tags}
                selectedTags={ticket.tags ?? []}
              />
            ) : transcript ? (
              <div className="card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3">
                  <div>
                    <p className="text-xs font-medium text-white">Transcript</p>
                    <p className="mt-0.5 text-[11px] text-ink-500">
                      {messages.length} messages captured
                    </p>
                  </div>
                  <a
                    href={`/api/tickets/${ticket.id}/transcript`}
                    className="btn-secondary h-8 px-3 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" /> Download HTML
                  </a>
                </div>
                <iframe
                  title="Ticket transcript"
                  srcDoc={transcript}
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  className="h-[65vh] min-h-[360px] w-full border-0 bg-black sm:h-[640px]"
                />
              </div>
            ) : (
              <TicketChat
                ticketId={ticket.id}
                messages={messages}
                canPost={false}
                closed
                participants={participants}
                mentionNames={mentionNames}
                channelNames={channelNames}
                closeRequest={ticket.closeRequest}
                canNote={false}
              />
            )}
          </div>

          <div className="space-y-4">
            <div className="card p-4">
              <p className="mb-3 text-xs font-medium text-white">Details</p>
              <DetailRow icon={User} label="Opened by">
                {ticket.username}
                <span className="ml-1.5 font-mono text-[10px] text-ink-500">{ticket.userId}</span>
              </DetailRow>
              <DetailRow icon={UserCheck} label="Claimed by">
                {ticket.claimedByName || <span className="text-ink-500">Nobody yet</span>}
              </DetailRow>
              <DetailRow icon={Crown} label="Priority">
                {ticket.priority === "premium" ? (
                  <span className="text-amber-300">Premium priority support</span>
                ) : (
                  <span className="text-ink-500">Standard</span>
                )}
              </DetailRow>
              <DetailRow icon={Hourglass} label="Reply status">
                {ticket.status === "closed" ? (
                  <span className="text-ink-500">Closed</span>
                ) : ticket.awaitingUser ? (
                  <span className="text-amber-300">Awaiting user</span>
                ) : (
                  <span className="text-ink-300">Active</span>
                )}
              </DetailRow>
              {calledUserIds.length > 0 && (
                <DetailRow icon={UserPlus} label="Called in">
                  {calledUserIds.map((id) => mentionNames[id] ?? id).join(", ")}
                </DetailRow>
              )}
              {ticket.closeRequest && (
                <DetailRow icon={BellRing} label="Close requested">
                  {ticket.closeRequest.requestedByName}
                  <span className="mt-0.5 block text-[11px] text-ink-500">
                    {ticket.closeRequest.reason}
                  </span>
                </DetailRow>
              )}
              <DetailRow icon={Clock} label="Opened">
                {formatDate(ticket.createdAt)}
              </DetailRow>
              <DetailRow icon={Clock} label="First response">
                {ticket.firstResponseAt
                  ? formatDuration(ticket.firstResponseAt - ticket.createdAt)
                  : "—"}
              </DetailRow>
              <DetailRow icon={Lock} label="Closed">
                {ticket.closedAt ? (
                  <>
                    {formatDate(ticket.closedAt)}
                    <span className="mt-0.5 block text-[11px] text-ink-500">
                      by {ticket.closedByName || "Unknown"}
                      {ticket.closeReason ? ` · ${ticket.closeReason}` : ""}
                    </span>
                  </>
                ) : (
                  <span className="text-ink-500">Still open</span>
                )}
              </DetailRow>
              <DetailRow icon={MessageSquare} label="Messages">
                {messages.length > 0 ? messages.length : "None yet"}
              </DetailRow>
              <DetailRow icon={Hash} label="Thread">
                <span className="break-all font-mono text-[10px] text-ink-400">{ticket.channelId}</span>
              </DetailRow>
            </div>

            <TicketTags
              ticketId={ticket.id}
              tags={config.tickets.tags}
              selected={ticket.tags ?? []}
              canEdit={staff && ticket.status === "open"}
            />

            {threadUrl && (
              <a
                href={threadUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary w-full justify-center"
              >
                <ExternalLink className="h-4 w-4" /> Open Discord thread
              </a>
            )}

            <div className="card p-4">
              <p className="text-xs font-medium text-white">Ticket category</p>
              <p className="mt-1 text-xs leading-5 text-ink-500">
                {config.tickets.categories.find((entry) => entry.id === ticket.categoryId)
                  ?.description || "No description configured for this category."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
