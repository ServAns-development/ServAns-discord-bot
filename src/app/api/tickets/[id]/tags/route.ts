import { NextResponse } from "next/server";
import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { recordAudit } from "@shared/audit";
import { apiUser, jsonError, readJson } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TICKET_TAGS = 8;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  if (!user.access.canUseTickets) {
    return jsonError("You do not have permission to tag tickets", 403);
  }
  const { id } = await context.params;
  const store = getStore();
  const ticket = await store.getTicket(id);
  if (!ticket) {
    return jsonError("Ticket not found", 404);
  }
  if (ticket.status !== "open") {
    return jsonError("Closed tickets cannot be tagged", 400);
  }

  const body = await readJson(request);
  const requested = Array.isArray(body?.tagIds)
    ? body.tagIds.filter((entry): entry is string => typeof entry === "string")
    : [];

  const config = await readConfig();
  const allowed = new Set(config.tickets.tags.map((tag) => tag.id));
  const tagIds = Array.from(new Set(requested.filter((entry) => allowed.has(entry)))).slice(
    0,
    MAX_TICKET_TAGS,
  );

  const updated = await store.updateTicket(ticket.id, { tags: tagIds });
  if (!updated) {
    return jsonError("Ticket not found", 404);
  }
  const previous = ticket.tags ?? [];
  const added = tagIds.filter((id) => !previous.includes(id));
  const removed = previous.filter((id) => !tagIds.includes(id));
  const labelFor = (id: string) =>
    config.tickets.tags.find((tag) => tag.id === id)?.label ?? id;
  const changes = [
    ...added.map((id) => `+${labelFor(id)}`),
    ...removed.map((id) => `-${labelFor(id)}`),
  ];
  await recordAudit({
    actor: { id: user.id, name: user.displayName },
    action: "ticket.tags",
    summary: `${user.displayName} updated tags on ticket #${String(ticket.number).padStart(4, "0")}${
      changes.length ? ` (${changes.join(", ")})` : ""
    }.`,
    targetType: "ticket",
    targetId: ticket.id,
    targetLabel: `#${String(ticket.number).padStart(4, "0")} · ${ticket.username}`,
    metadata: { tags: tagIds.join(", ") || null },
  });
  return NextResponse.json({ ticket: updated });
}
