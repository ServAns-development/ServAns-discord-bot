import type { BotConfig } from "./types";

export type Access = {
  /** Administrator or CEO: everything, including the container editor and stats. */
  canEdit: boolean;
  /** Administrator or CEO: sees aggregate statistics and staff leaderboards. */
  canViewStats: boolean;
  /** Administrator, CEO, moderator or a configured ticket-access role. */
  canUseTickets: boolean;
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
  const label: Access["label"] = isAdmin
    ? "Administrator"
    : isCeo
      ? "CEO"
      : isModerator
        ? "Moderator"
        : isTicketStaff
          ? "Ticket staff"
          : "Member";
  return {
    canEdit,
    canViewStats: canEdit,
    canUseTickets,
    isAdmin,
    isCeo,
    isModerator,
    label,
  };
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
