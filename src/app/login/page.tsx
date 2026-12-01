import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ShieldAlert, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Copyright } from "@/components/copyright";
import { discordConfigured, getSessionUser } from "@/lib/session";
import { readConfig } from "@shared/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  forbidden: "Your Discord account does not have a role configured for this dashboard.",
  not_member: "You are not a member of the configured Discord server.",
  state: "The sign-in attempt expired. Please try again.",
  failed: "Discord did not complete the sign-in. Please try again.",
  cancelled: "Sign-in was cancelled.",
  setup: "The bot is not configured yet. Set the guild ID in config.json first.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getSessionUser();
  if (user) {
    redirect(user.access.canEdit ? "/editor" : "/tickets");
  }
  const params = await searchParams;
  const config = await readConfig();
  const configured = discordConfigured();
  const error = params.error ? ERRORS[params.error] ?? "Something went wrong. Please try again." : null;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-12">
      <div className="hero-glow pointer-events-none absolute inset-0" />
      <div className="grid-bg pointer-events-none absolute inset-0 opacity-60" />

      <div className="relative w-full max-w-[420px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <Link href="/" className="mb-6 inline-flex items-center gap-2.5">
            <BrandMark className="h-9 w-9" />
            <span className="text-xl font-semibold tracking-tight text-white">
              {config.appName}
            </span>
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Staff sign in</h1>
          <p className="mt-2 max-w-sm text-sm leading-6 text-ink-400">
            This dashboard is private. Sign in with Discord and we will check your roles in the
            server automatically.
          </p>
        </div>

        <div className="card p-5 shadow-glow sm:p-6">
          {error && (
            <p className="mb-4 flex items-start gap-2 rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm leading-5 text-red-300">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </p>
          )}

          {configured.ok && config.guildId ? (
            <Link href="/api/auth/discord/login" className="btn-primary w-full">
              Continue with Discord
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <div className="rounded-md border border-amber-400/20 bg-amber-400/[0.06] p-4 text-sm leading-6 text-amber-200/90">
              <div className="mb-2 flex items-center gap-2 font-medium text-amber-200">
                <ShieldAlert className="h-4 w-4" />
                Discord is not configured
              </div>
              <p className="text-xs leading-5 text-amber-200/70">
                Add the missing values to <code className="kbd">.env</code> and set{" "}
                <code className="kbd">guildId</code> in <code className="kbd">config.json</code>,
                then restart the dashboard.
              </p>
              {!configured.ok && (
                <p className="mt-2 font-mono text-[11px] text-amber-200/60">
                  Missing: {configured.missing.join(", ")}
                </p>
              )}
              {configured.ok && !config.guildId && (
                <p className="mt-2 font-mono text-[11px] text-amber-200/60">Missing: guildId</p>
              )}
            </div>
          )}

          <div className="mt-5 space-y-2.5 border-t border-white/[0.07] pt-5 text-[11px] leading-5 text-ink-500">
            <p className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              Administrators and CEOs can open the container editor, statistics and every ticket.
            </p>
            <p className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              Moderators and the configured ticket role can view and handle tickets.
            </p>
          </div>
        </div>

        <Copyright className="mt-6 text-center" />
      </div>
    </div>
  );
}
