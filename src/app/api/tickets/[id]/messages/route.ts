import { NextResponse } from "next/server";
import { canStaffReply } from "@shared/access";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { claimTicket, postWebMessage, TicketError } from "@shared/tickets";
import { apiUser, jsonError, readJson } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  const { id } = await context.params;
  const store = getStore();
  let ticket = await store.getTicket(id);
  if (!ticket) {
    return jsonError("Ticket not found", 404);
  }
  if (ticket.userId !== user.id && !user.access.canUseTickets) {
    return jsonError("You do not have permission to reply to this ticket", 403);
  }
  if (ticket.status !== "open") {
    return jsonError("This ticket is closed", 400);
  }

  const body = await readJson(request);
  const content = typeof body?.content === "string" ? body.content : "";
  if (!content.trim()) {
    return jsonError("Write a message before sending.");
  }

  const internal = body?.internal === true;
  const isStaff = user.access.canUseTickets && ticket.userId !== user.id;
  if (internal && !isStaff) {
    return jsonError("Only staff can add internal notes", 403);
  }

  const config = await readConfig();

  // Staff replies are only allowed from the website. The first public reply on
  // an unclaimed ticket claims it; internal notes never claim a ticket and do
  // not count as a response to the opener.
  if (!internal && ticket.userId !== user.id) {
    if (!ticket.claimedBy) {
      try {
        ticket = await claimTicket(
          ticket,
          { id: user.id, name: user.displayName, roles: user.roles },
          config,
        );
      } catch (error) {
        if (error instanceof TicketError) {
          return jsonError(error.message, 400);
        }
        throw error;
      }
    } else if (
      ticket.claimedBy !== user.id &&
      !canStaffReply(ticket, user.id, user.roles, config)
    ) {
      return jsonError(
        `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can reply.`,
        403,
      );
    }
  }

  try {
    const message = await postWebMessage({
      config,
      ticket,
      author: { id: user.id, name: user.displayName, avatar: null },
      content,
      staff: isStaff,
      internal,
    });
    return NextResponse.json({ ok: true, message });
  } catch (error) {
    if (error instanceof TicketError) {
      return jsonError(error.message, 400);
    }
    console.error("[api] Could not send the ticket message:", error);
    return jsonError("Could not send the message. Try again.", 500);
  }
}
