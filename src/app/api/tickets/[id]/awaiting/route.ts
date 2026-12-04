import { NextResponse } from "next/server";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { setTicketAwaitingUser, TicketError } from "@shared/tickets";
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
  if (typeof body?.awaiting !== "boolean") {
    return jsonError("Choose whether the ticket is awaiting the user.");
  }
  try {
    const config = await readConfig();
    const updated = await setTicketAwaitingUser(
      ticket,
      { id: user.id, name: user.displayName, roles: user.roles },
      config,
      body.awaiting,
    );
    return NextResponse.json({ ticket: updated });
  } catch (error) {
    if (error instanceof TicketError) {
      return jsonError(error.message, 400);
    }
    console.error("[api] Could not update the ticket status:", error);
    return jsonError("Could not update the ticket status", 500);
  }
}
