import { getStore, newTicketId } from "./store";
import type { AuditAction, AuditEntry, AuditTargetType } from "./types";

export type AuditInput = {
  actor: { id: string; name: string };
  action: AuditAction;
  summary: string;
  targetType: AuditTargetType;
  targetId?: string;
  targetLabel?: string;
  metadata?: AuditEntry["metadata"];
};

/**
 * Appends an entry to the site-wide audit log. Auditing must never break the
 * action it describes, so failures are logged and swallowed.
 */
export async function recordAudit(input: AuditInput): Promise<void> {
  const entry: AuditEntry = {
    id: newTicketId(),
    at: Date.now(),
    actorId: input.actor.id,
    actorName: input.actor.name,
    action: input.action,
    summary: input.summary.slice(0, 500),
    targetType: input.targetType,
    targetId: input.targetId,
    targetLabel: input.targetLabel,
    metadata: input.metadata,
  };
  try {
    const store = getStore();
    await store.init();
    await store.insertAudit(entry);
  } catch (error) {
    console.error("[audit] Could not record the audit entry:", error);
  }
}
