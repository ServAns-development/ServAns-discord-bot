import { NextResponse } from "next/server";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { requestTicketClose, TicketError } from "@shared/tickets";
import { apiUser, jsonError, readJson } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  if (!user.access.canUseTickets) {
    return jsonError("You do not have permission to handle tickets", 403);
  }
  const { id } = await context.params;
  const store = getStore();
  const ticket = await store.getTicket(id);
  if (!ticket) {
    return jsonError("Ticket not found", 404);
  }
  const body = await readJson(request);
  const reason = typeof body?.reason === "string" ? body.reason : "";
  if (!reason.trim()) {
    return jsonError("Give a reason for closing the ticket.");
  }
  try {
    const config = await readConfig();
    const updated = await requestTicketClose(
      ticket,
      { id: user.id, name: user.displayName, roles: user.roles },
      config,
      reason,
    );
    return NextResponse.json({ ticket: updated });
  } catch (error) {
    if (error instanceof TicketError) {
      return jsonError(error.message, 400);
    }
    console.error("[api] Could not send the close request:", error);
    return jsonError("Could not send the close request", 500);
  }
}
