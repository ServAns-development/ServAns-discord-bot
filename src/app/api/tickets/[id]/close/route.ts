import { NextResponse } from "next/server";
import { canStaffReply } from "@shared/access";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { closeTicket, TicketError } from "@shared/tickets";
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
  const ticket = await store.getTicket(id);
  if (!ticket) {
    return jsonError("Ticket not found", 404);
  }
  const config = await readConfig();
  const isOwner = ticket.userId === user.id;
  if (!user.access.canUseTickets && !(isOwner && config.tickets.allowUserClose)) {
    return jsonError("You do not have permission to close this ticket", 403);
  }
  if (
    user.access.canUseTickets &&
    !isOwner &&
    !canStaffReply(ticket, user.id, user.roles, config)
  ) {
    return jsonError(
      `This ticket is claimed by ${ticket.claimedByName ?? "another staff member"}. Only they (or a higher-ranked staff member) can close it.`,
      403,
    );
  }
  const body = await readJson(request);
  const reason = typeof body?.reason === "string" ? body.reason.slice(0, 300) : null;
  try {
    const updated = await closeTicket({
      config,
      ticket,
      actor: { id: user.id, name: user.displayName },
      reason,
    });
    return NextResponse.json({ ticket: updated });
  } catch (error) {
    if (error instanceof TicketError) {
      return jsonError(error.message, 400);
    }
    console.error("[api] Close failed:", error);
    return jsonError("Could not close the ticket", 500);
  }
}
