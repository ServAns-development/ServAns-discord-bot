import type { LucideIcon } from "lucide-react";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-ink-500">{eyebrow}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 text-xs text-ink-400">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <p className="metric-value mt-3 text-xl tabular">{value}</p>
      {hint && <p className="mt-1 text-[11px] text-ink-500">{hint}</p>}
    </div>
  );
}

export function StatusBadge({
  status,
  claimed,
  awaitingUser,
}: {
  status: "open" | "closed";
  claimed?: boolean;
  awaitingUser?: boolean;
}) {
  if (status === "closed") {
    return (
      <span className="badge border-white/10 bg-white/[0.03] text-ink-400">
        <span className="h-1.5 w-1.5 rounded-full bg-ink-500" />
        Closed
      </span>
    );
  }
  if (awaitingUser) {
    return (
      <span className="badge border-amber-400/20 bg-amber-400/10 text-amber-300">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        Awaiting user
      </span>
    );
  }
  if (claimed) {
    return (
      <span className="badge border-sky-400/20 bg-sky-400/10 text-sky-300">
        <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
        Claimed
      </span>
    );
  }
  return (
    <span className="badge border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
      Open
    </span>
  );
}
