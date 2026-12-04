"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  ExternalLink,
  FileText,
  LayoutTemplate,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  ScrollText,
  Settings2,
  ShieldCheck,
  X,
} from "lucide-react";
import { Logo } from "./logo";

export type ShellUser = {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  label: string;
};

type NavEntry = {
  href: string;
  label: string;
  icon: typeof LifeBuoy;
  active: boolean;
  badge?: number;
};

function buildNav({
  pathname,
  isStaff,
  canViewStats,
  canEdit,
  unreadCount,
}: {
  pathname: string;
  isStaff: boolean;
  canViewStats: boolean;
  canEdit: boolean;
  unreadCount: number;
}): NavEntry[] {
  const entries: NavEntry[] = [
    {
      href: "/tickets",
      label: isStaff ? "Tickets" : "My tickets",
      icon: LifeBuoy,
      active:
        pathname === "/tickets" ||
        (pathname.startsWith("/tickets/") && !pathname.startsWith("/tickets/stats")),
      badge: isStaff ? unreadCount : 0,
    },
  ];
  if (isStaff) {
    entries.push({
      href: "/transcripts",
      label: "Transcripts",
      icon: FileText,
      active: pathname.startsWith("/transcripts"),
    });
  }
  if (canViewStats) {
    entries.push({
      href: "/tickets/stats",
      label: "Statistics",
      icon: BarChart3,
      active: pathname.startsWith("/tickets/stats"),
    });
  }
  if (canEdit) {
    entries.push(
      {
        href: "/audit",
        label: "Audit log",
        icon: ScrollText,
        active: pathname.startsWith("/audit"),
      },
      {
        href: "/changelog",
        label: "Changelog",
        icon: Megaphone,
        active: pathname.startsWith("/changelog"),
      },
      {
        href: "/editor",
        label: "Container editor",
        icon: LayoutTemplate,
        active: pathname.startsWith("/editor"),
      },
      {
        href: "/config",
        label: "Config manager",
        icon: Settings2,
        active: pathname.startsWith("/config"),
      },
    );
  }
  return entries;
}

function NavLink({ entry }: { entry: NavEntry }) {
  return (
    <Link
      href={entry.href}
      className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors ${
        entry.active
          ? "bg-white/[0.07] text-white"
          : "text-ink-400 hover:bg-white/[0.04] hover:text-white"
      }`}
    >
      <entry.icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{entry.label}</span>
      {(entry.badge ?? 0) > 0 && (
        <span
          className="ml-auto min-w-5 rounded-full bg-accent px-1.5 text-center font-mono text-[10px] font-semibold leading-5 text-black"
          aria-label={`${entry.badge} unread ticket${entry.badge === 1 ? "" : "s"}`}
        >
          {entry.badge! > 99 ? "99+" : entry.badge}
        </span>
      )}
    </Link>
  );
}

function AccountCard({
  user,
  showLogout = true,
}: {
  user: ShellUser;
  showLogout?: boolean;
}) {
  return (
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
      {showLogout && (
        <a
          href="/api/auth/logout"
          title="Sign out"
          className="grid h-8 w-8 place-items-center rounded text-ink-500 transition-colors hover:bg-white/5 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
        </a>
      )}
    </div>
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
  const entries = buildNav({ pathname, isStaff, canViewStats, canEdit, unreadCount });

  return (
    <aside className="sticky top-0 hidden h-screen flex-col border-r border-white/[0.07] bg-ink-950 px-3 py-4 md:flex">
      <div className="px-2 pb-6">
        <Logo href="/" />
      </div>

      <nav className="space-y-0.5">
        <p className="px-2.5 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-ink-600">
          Workspace
        </p>
        {entries.map((entry) => (
          <NavLink key={entry.href} entry={entry} />
        ))}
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
        <AccountCard user={user} />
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
  const [open, setOpen] = useState(false);
  const entries = buildNav({ pathname, isStaff, canViewStats, canEdit, unreadCount });

  // Close the drawer after navigating.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Lock page scroll and allow Escape while the drawer is open.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.07] bg-black/90 px-4 py-2.5 backdrop-blur md:hidden">
        <Logo href="/" />
        <div className="flex items-center gap-1.5">
          <Link
            href="/tickets"
            className={`relative grid h-10 w-10 place-items-center rounded-md ${
              pathname.startsWith("/tickets") ? "bg-white/10 text-white" : "text-ink-400"
            }`}
            aria-label={unreadCount > 0 ? `Tickets (${unreadCount} unread)` : "Tickets"}
          >
            <LifeBuoy className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute right-1 top-1 min-w-4 rounded-full bg-accent px-1 text-center font-mono text-[9px] font-semibold leading-4 text-black">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="grid h-10 w-10 place-items-center rounded-md text-ink-300 transition-colors hover:bg-white/5 hover:text-white"
            aria-label="Open navigation menu"
            aria-expanded={open}
            aria-controls="mobile-navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div
            id="mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            className="absolute right-0 top-0 flex h-full w-[min(20rem,86vw)] flex-col border-l border-white/10 bg-ink-950 p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-5">
              <Logo href="/" />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid h-10 w-10 place-items-center rounded-md text-ink-400 transition-colors hover:bg-white/5 hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="space-y-1 overflow-y-auto">
              <p className="px-2.5 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-ink-600">
                Workspace
              </p>
              {entries.map((entry) => (
                <Link
                  key={entry.href}
                  href={entry.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-center gap-3 rounded-md px-2.5 py-2.5 text-sm transition-colors ${
                    entry.active
                      ? "bg-white/[0.08] text-white"
                      : "text-ink-300 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <entry.icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{entry.label}</span>
                  {(entry.badge ?? 0) > 0 && (
                    <span className="ml-auto min-w-5 rounded-full bg-accent px-1.5 text-center font-mono text-[10px] font-semibold leading-5 text-black">
                      {entry.badge! > 99 ? "99+" : entry.badge}
                    </span>
                  )}
                </Link>
              ))}
            </nav>

            <div className="mt-5 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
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

            <div className="mt-auto space-y-2 pt-5">
              <AccountCard user={user} />
              <div className="flex items-center justify-between px-1 text-[10px] text-ink-600">
                <span className="font-mono uppercase tracking-wider">Store · {storeKind}</span>
                <div className="flex items-center gap-3">
                  <a
                    href="https://github.com/ServAns-development"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                    title="GitHub"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href="https://discord.gg/zSnxhBAwR7"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-white"
                    title="Discord"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
