import { readConfig } from "@shared/config";
import { getStore } from "@shared/store";
import { buildTranscriptHtml } from "@shared/transcript";
import { apiUser, jsonError } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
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
  if (!user.access.canUseTickets && ticket.userId !== user.id) {
    return jsonError("You do not have permission to view this transcript", 403);
  }
  const stored = await store.getTranscript(id);
  if (!stored) {
    return jsonError("No transcript is available for this ticket", 404);
  }
  const allMessages = await store.listMessages(id);
  const messages = user.access.canUseTickets
    ? allMessages
    : allMessages.filter((message) => !message.internal);
  const html =
    allMessages.length > 0
      ? buildTranscriptHtml(await readConfig(), ticket, messages)
      : stored;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="ticket-${String(ticket.number).padStart(4, "0")}.html"`,
      "Cache-Control": "private, no-store",
    },
  });
}
