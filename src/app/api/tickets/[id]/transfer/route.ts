import { NextResponse } from "next/server";
import { readConfig } from "@shared/config";
import { getGuildMember } from "@shared/discord";
import { getStore } from "@shared/store";
import { TicketError, transferTicket } from "@shared/tickets";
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
  const targetId = typeof body?.userId === "string" ? body.userId.trim() : "";
  if (!/^\d{5,25}$/.test(targetId)) {
    return jsonError("Choose a staff member to transfer the ticket to.");
  }
  try {
    const config = await readConfig();
    const member = config.guildId ? await getGuildMember(config.guildId, targetId) : null;
    if (!member) {
      return jsonError("That member is not in this server.", 404);
    }
    const name = member.nick || member.user.global_name || member.user.username;
    const updated = await transferTicket(
      ticket,
      { id: user.id, name: user.displayName, roles: user.roles },
      { id: targetId, name, roles: member.roles },
      config,
    );
    return NextResponse.json({ ticket: updated, member: { id: targetId, name } });
  } catch (error) {
    if (error instanceof TicketError) {
      return jsonError(error.message, 400);
    }
    console.error("[api] Could not transfer the ticket:", error);
    return jsonError("Could not transfer the ticket", 500);
  }
}
