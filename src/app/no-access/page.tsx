import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, LogOut, ShieldAlert } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Copyright } from "@/components/copyright";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "No access" };

export default async function NoAccessPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-12">
      <div className="hero-glow pointer-events-none absolute inset-0" />
      <div className="grid-bg pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative w-full max-w-[440px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandMark className="mb-6 h-9 w-9" />
          <div className="mb-3 grid h-11 w-11 place-items-center rounded-full border border-red-500/20 bg-red-500/10">
            <ShieldAlert className="h-5 w-5 text-red-300" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">No dashboard access</h1>
          <p className="mt-2 max-w-sm text-sm leading-6 text-ink-400">
            You are signed in as <span className="text-ink-200">{user.displayName}</span>, but none of
            your Discord roles are configured for the ticket dashboard.
          </p>
          <p className="mt-3 max-w-sm text-xs leading-5 text-ink-500">
            Ask an administrator to add one of your roles to{" "}
            <code className="kbd">ticketAccessRoleIds</code> in the config.
          </p>
        </div>
        <div className="card flex flex-col gap-2 p-4">
          <Link href="https://discord.gg/zSnxhBAwR7" className="btn-secondary w-full">
            Join the Discord
          </Link>
          <a href="/api/auth/logout" className="btn-ghost w-full">
            <LogOut className="h-4 w-4" /> Sign out
          </a>
        </div>
        <div className="mt-6 flex items-center justify-center gap-1.5 text-xs text-ink-500">
          <ArrowLeft className="h-3.5 w-3.5" />
          <Link href="/" className="transition-colors hover:text-white">
            Back to the start
          </Link>
        </div>
        <Copyright className="mt-6 text-center" />
      </div>
    </div>
  );
}
