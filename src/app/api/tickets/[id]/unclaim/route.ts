import { NextResponse } from "next/server";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { TicketError, unclaimTicket } from "@shared/tickets";
import { apiUser, jsonError } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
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
  try {
    const config = await readConfig();
    const updated = await unclaimTicket(
      ticket,
      { id: user.id, name: user.displayName, roles: user.roles },
      config,
    );
    return NextResponse.json({ ticket: updated });
  } catch (error) {
    if (error instanceof TicketError) {
      return jsonError(error.message, 400);
    }
    console.error("[api] Could not unclaim the ticket:", error);
    return jsonError("Could not unclaim the ticket", 500);
  }
}
