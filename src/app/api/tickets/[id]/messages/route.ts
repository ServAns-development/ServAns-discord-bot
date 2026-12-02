import { NextResponse } from "next/server";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { postWebMessage, TicketError } from "@shared/tickets";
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

  try {
    const config = await readConfig();
    const message = await postWebMessage({
      config,
      ticket,
      author: { id: user.id, name: user.displayName, avatar: null },
      content,
      staff: user.access.canUseTickets && ticket.userId !== user.id,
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
