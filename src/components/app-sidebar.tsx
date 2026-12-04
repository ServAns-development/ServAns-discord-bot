"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  ExternalLink,
  FileText,
  LayoutTemplate,
  LifeBuoy,
  LogOut,
  Megaphone,
  MessageCircle,
  ScrollText,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { Logo } from "./logo";

export type ShellUser = {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  label: string;
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  badge = 0,
}: {
  href: string;
  label: string;
  icon: typeof LifeBuoy;
  active: boolean;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors ${
        active
          ? "bg-white/[0.07] text-white"
          : "text-ink-400 hover:bg-white/[0.04] hover:text-white"
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
      {badge > 0 && (
        <span
          className="ml-auto min-w-5 rounded-full bg-accent px-1.5 text-center font-mono text-[10px] font-semibold leading-5 text-black"
          aria-label={`${badge} unread ticket${badge === 1 ? "" : "s"}`}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Link>
  );
}

export function AppSidebar({
  user,
  canEdit,
  canViewStats,
  isStaff,
  storeKind,
  unreadCount = 0,
}: {
  user: ShellUser;
  canEdit: boolean;
  canViewStats: boolean;
  isStaff: boolean;
  storeKind: string;
  unreadCount?: number;
}) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/tickets" ? pathname === "/tickets" || pathname.startsWith("/tickets/") && !pathname.startsWith("/tickets/stats") : pathname.startsWith(href);

  return (
    <aside className="sticky top-0 hidden h-screen flex-col border-r border-white/[0.07] bg-ink-950 px-3 py-4 md:flex">
      <div className="px-2 pb-6">
        <Logo href="/" />
      </div>

      <nav className="space-y-0.5">
        <p className="px-2.5 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-ink-600">
          Workspace
        </p>
        {isStaff && (
          <NavLink
            href="/tickets"
            label="Tickets"
            icon={LifeBuoy}
            active={isActive("/tickets") && !pathname.startsWith("/tickets/stats")}
            badge={unreadCount}
          />
        )}
        {!isStaff && (
          <NavLink href="/tickets" label="My tickets" icon={LifeBuoy} active={isActive("/tickets")} />
        )}
        {isStaff && (
          <NavLink
            href="/transcripts"
            label="Transcripts"
            icon={FileText}
            active={pathname.startsWith("/transcripts")}
          />
        )}
        {canViewStats && (
          <NavLink href="/tickets/stats" label="Statistics" icon={BarChart3} active={pathname.startsWith("/tickets/stats")} />
        )}
        {canEdit && (
          <NavLink
            href="/audit"
            label="Audit log"
            icon={ScrollText}
            active={pathname.startsWith("/audit")}
          />
        )}
        {canEdit && (
          <NavLink
            href="/changelog"
            label="Changelog"
            icon={Megaphone}
            active={pathname.startsWith("/changelog")}
          />
        )}
        {canEdit && (
          <NavLink
            href="/editor"
            label="Container editor"
            icon={LayoutTemplate}
            active={pathname.startsWith("/editor")}
          />
        )}
        {canEdit && (
          <NavLink
            href="/config"
            label="Config manager"
            icon={Settings2}
            active={pathname.startsWith("/config")}
          />
        )}
      </nav>

      <div className="mt-6 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-300">
          <ShieldCheck className="h-3.5 w-3.5 text-accent" />
          {user.label}
        </div>
        <p className="mt-1.5 text-[11px] leading-5 text-ink-500">
          {canEdit
            ? "Full access to tickets, statistics, the container editor and config manager."
            : canViewStats
              ? "Access to every ticket and team statistics."
              : isStaff
                ? "Handle every ticket and reply from the website or Discord."
                : "Open and follow your own support tickets from the website."}
        </p>
      </div>

      <div className="mt-auto space-y-2 pt-6">
        <div className="flex items-center gap-2.5 rounded-md border border-white/[0.07] bg-white/[0.02] p-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar */}
          <img
            src={user.avatarUrl}
            alt=""
            className="h-8 w-8 rounded-full border border-white/10 bg-ink-800"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-medium text-white">{user.displayName}</p>
            <p className="truncate text-[10px] text-ink-500">@{user.username}</p>
          </div>
          <a
            href="/api/auth/logout"
            title="Sign out"
            className="grid h-7 w-7 place-items-center rounded text-ink-500 transition-colors hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
          </a>
        </div>
        <div className="flex items-center justify-between px-1 text-[10px] text-ink-600">
          <span className="font-mono uppercase tracking-wider">Store · {storeKind}</span>
          <div className="flex items-center gap-2">
            <a
              href="https://github.com/ServAns-development"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-white"
              title="GitHub"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="https://discord.gg/zSnxhBAwR7"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-white"
              title="Discord"
            >
              <MessageCircle className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function MobileBar({
  user,
  unreadCount = 0,
}: {
  user: ShellUser;
  unreadCount?: number;
}) {
  const pathname = usePathname();
  return (
    <div className="sticky top-0 z-20 flex items-center justify-between border-b border-white/[0.07] bg-black/90 px-4 py-3 backdrop-blur md:hidden">
      <Logo href="/" />
      <div className="flex items-center gap-2">
        <Link
          href="/tickets"
          className={`relative grid h-8 w-8 place-items-center rounded-md ${
            pathname.startsWith("/tickets") ? "bg-white/10 text-white" : "text-ink-400"
          }`}
          aria-label={
            unreadCount > 0 ? `Tickets (${unreadCount} unread)` : "Tickets"
          }
        >
          <LifeBuoy className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" />
          )}
        </Link>
        {/* eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar */}
        <img
          src={user.avatarUrl}
          alt=""
          className="h-7 w-7 rounded-full border border-white/10 bg-ink-800"
        />
      </div>
    </div>
  );
}
