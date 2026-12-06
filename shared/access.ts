import type { BotConfig, TicketRecord } from "./types";

export type Access = {
  /** CEO or Administrator: everything, including the container editor and stats. */
  canEdit: boolean;
  /** CEO or Administrator: sees aggregate statistics and staff leaderboards. */
  canViewStats: boolean;
  /** CEO, Administrator, moderator or a configured ticket-access role. */
  canUseTickets: boolean;
  /** CEO, Administrator or moderator: timeout, purge and chat mute. */
  canModerate: boolean;
  /** CEO or Administrator: ban and temporary ban. */
  canBan: boolean;
  isAdmin: boolean;
  isCeo: boolean;
  isModerator: boolean;
  /** Human readable staff label for the dashboard. */
  label: "Administrator" | "CEO" | "Moderator" | "Ticket staff" | "Member";
};

export function intersect(roles: string[], ids: string[]): boolean {
  if (ids.length === 0) {
    return false;
  }
  const set = new Set(ids);
  return roles.some((role) => set.has(role));
}

export function accessForRoles(roles: string[], config: BotConfig): Access {
  const isAdmin = intersect(roles, config.roles.adminRoleIds);
  const isCeo = intersect(roles, config.roles.ceoRoleIds);
  const isModerator = intersect(roles, config.roles.moderatorRoleIds);
  const isTicketStaff = intersect(roles, config.roles.ticketAccessRoleIds);
  const canEdit = isAdmin || isCeo;
  const canUseTickets = canEdit || isModerator || isTicketStaff;
  const canModerate = canEdit || isModerator;
  const canBan = canEdit;
  const label: Access["label"] = isCeo
    ? "CEO"
    : isAdmin
      ? "Administrator"
      : isModerator
        ? "Moderator"
        : isTicketStaff
          ? "Ticket staff"
          : "Member";
  return {
    canEdit,
    canViewStats: canEdit,
    canUseTickets,
    canModerate,
    canBan,
    isAdmin,
    isCeo,
    isModerator,
    label,
  };
}

/**
 * Staff hierarchy used to decide who may step into a claimed ticket:
 * CEO (5) > Administrator (4) > Discord Moderator (2) > Ticket access (1).
 *
 * Rank 3 is intentionally unused. Tickets claimed before the hierarchy change
 * stored the old CEO rank (3) there, so `storedStaffRank` upgrades it to the
 * current CEO rank when reading existing records.
 */
export function staffRank(roles: string[], config: BotConfig): number {
  if (intersect(roles, config.roles.ceoRoleIds)) {
    return 5;
  }
  if (intersect(roles, config.roles.adminRoleIds)) {
    return 4;
  }
  if (intersect(roles, config.roles.moderatorRoleIds)) {
    return 2;
  }
  if (intersect(roles, config.roles.ticketAccessRoleIds)) {
    return 1;
  }
  return 0;
}

/**
 * Normalizes a rank stored on an existing ticket. Legacy records wrote the CEO
 * rank as 3; the current scale uses 5 so CEOs sit above administrators.
 */
export function storedStaffRank(rank: number | null | undefined): number {
  if (rank === 3) {
    return 5;
  }
  return rank ?? 0;
}

/**
 * Whether a staff member may reply to (or close) a ticket. Unclaimed tickets
 * are open to any staff member; once claimed, only the claimer and staff with
 * a strictly higher rank may act. Legacy tickets with no stored claimer rank
 * are treated as rank 0 so any staff member can still step in.
 */
export function canStaffReply(
  ticket: Pick<TicketRecord, "claimedBy" | "claimedByRank" | "calledUserIds">,
  actorId: string,
  roles: string[],
  config: BotConfig,
): boolean {
  if (!ticket.claimedBy) {
    return true;
  }
  if (ticket.claimedBy === actorId) {
    return true;
  }
  // Staff explicitly pulled in with "Call for help" can help with the ticket
  // even though they are not the claimer.
  if (ticket.calledUserIds?.includes(actorId)) {
    return true;
  }
  return staffRank(roles, config) > storedStaffRank(ticket.claimedByRank);
}

/** Every role that can see and handle any ticket. */
export function everyStaffRoleIds(config: BotConfig): string[] {
  return Array.from(
    new Set([
      ...config.roles.adminRoleIds,
      ...config.roles.ceoRoleIds,
      ...config.roles.moderatorRoleIds,
      ...config.roles.ticketAccessRoleIds,
      ...config.tickets.categories.flatMap((category) => category.staffRoleIds),
    ]),
  );
}
