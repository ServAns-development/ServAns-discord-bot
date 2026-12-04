import type { SessionUser } from "@/lib/session";
import { getStore, storeKindLabel } from "@shared/store";
import { AppSidebar, MobileBar } from "./app-sidebar";
import { Copyright } from "./copyright";

export async function AppShell({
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
  const unreadCount = user.access.canUseTickets
    ? await getStore()
        .countUnreadTickets(user.id)
        .catch((error) => {
          console.error("[shell] Could not count unread tickets:", error);
          return 0;
        })
    : 0;
  return (
    <div className="min-h-screen bg-black md:grid md:grid-cols-[248px_minmax(0,1fr)]">
      <AppSidebar
        user={shellUser}
        canEdit={user.access.canEdit}
        canViewStats={user.access.canViewStats}
        isStaff={user.access.canUseTickets}
        storeKind={storeKindLabel()}
        unreadCount={unreadCount}
      />
      <div className="min-w-0">
        <MobileBar
          user={shellUser}
          canEdit={user.access.canEdit}
          canViewStats={user.access.canViewStats}
          isStaff={user.access.canUseTickets}
          storeKind={storeKindLabel()}
          unreadCount={unreadCount}
        />
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
          {children}
          <Copyright className="mt-10 border-t border-white/[0.06] pt-5" />
        </main>
      </div>
    </div>
  );
}
