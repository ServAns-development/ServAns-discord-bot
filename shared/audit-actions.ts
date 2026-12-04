import type { AuditAction } from "./types";

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  "ticket.claim": "Claimed ticket",
  "ticket.unclaim": "Released claim",
  "ticket.transfer": "Transferred ticket",
  "ticket.escalate": "Escalated ticket",
  "ticket.call": "Called in helper",
  "ticket.remove-call": "Removed helper",
  "ticket.awaiting": "Changed awaiting status",
  "ticket.tags": "Updated tags",
  "ticket.close-request": "Requested close",
  "ticket.close": "Closed ticket",
  "config.save": "Saved configuration",
  "panel.publish": "Published panel",
  "panel.send": "Sent container",
  "changelog.send": "Sent changelog",
};

export const AUDIT_ACTION_GROUPS: { label: string; actions: AuditAction[] }[] = [
  {
    label: "Tickets",
    actions: [
      "ticket.claim",
      "ticket.unclaim",
      "ticket.transfer",
      "ticket.escalate",
      "ticket.call",
      "ticket.remove-call",
      "ticket.awaiting",
      "ticket.tags",
      "ticket.close-request",
      "ticket.close",
    ],
  },
  {
    label: "Configuration",
    actions: ["config.save"],
  },
  {
    label: "Panel & changelog",
    actions: ["panel.publish", "panel.send", "changelog.send"],
  },
];

export function isAuditAction(value: string): value is AuditAction {
  return Object.prototype.hasOwnProperty.call(AUDIT_ACTION_LABELS, value);
}

export function auditActionLabel(action: string): string {
  return isAuditAction(action) ? AUDIT_ACTION_LABELS[action] : action;
}
