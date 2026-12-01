import type { SessionUser } from "@/lib/session";
import { storeKindLabel } from "@shared/store";
import { AppSidebar, MobileBar } from "./app-sidebar";
import { Copyright } from "./copyright";

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const shellUser = {
    id: user.id,
    displayName: user.displayName,
    username: user.username,
    avatarUrl: user.avatarUrl,
    label: user.access.label,
  };
  return (
    <div className="min-h-screen bg-black md:grid md:grid-cols-[248px_minmax(0,1fr)]">
      <AppSidebar
        user={shellUser}
        canEdit={user.access.canEdit}
        canViewStats={user.access.canViewStats}
        canUseTickets={user.access.canUseTickets}
        storeKind={storeKindLabel()}
      />
      <div className="min-w-0">
        <MobileBar user={shellUser} />
        <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
          {children}
          <Copyright className="mt-10 border-t border-white/[0.06] pt-5" />
        </main>
      </div>
    </div>
  );
}
