"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Entry = number | "gap";

/**
 * Compact page window: always shows the first and last page, the current page
 * and its neighbours, and collapses the gaps with an ellipsis.
 */
function pageWindow(page: number, totalPages: number): Entry[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  const wanted = new Set<number>([1, totalPages, page, page - 1, page + 1]);
  const pages = Array.from(wanted)
    .filter((entry) => entry >= 1 && entry <= totalPages)
    .sort((a, b) => a - b);
  const result: Entry[] = [];
  let previous = 0;
  for (const entry of pages) {
    if (previous && entry - previous > 1) {
      result.push("gap");
    }
    result.push(entry);
    previous = entry;
  }
  return result;
}

const baseItem =
  "grid h-7 min-w-7 place-items-center rounded border px-2 text-[11px] font-medium transition-colors";
const idleItem = `${baseItem} border-white/10 text-ink-300 hover:border-white/20 hover:text-white`;
const activeItem = `${baseItem} border-accent/40 bg-accent/15 text-white`;
const disabledItem = `${baseItem} border-white/[0.06] text-ink-600`;

/**
 * Pagination controls. Pass `onChange` for client-side paging, or `basePath`
 * (for example `/transcripts?page=`) to render links from a server component.
 */
export function Pagination({
  page,
  totalPages,
  onChange,
  basePath,
  className = "",
}: {
  page: number;
  totalPages: number;
  onChange?: (page: number) => void;
  basePath?: string;
  className?: string;
}) {
  if (totalPages <= 1) {
    return null;
  }

  const previousDisabled = page <= 1;
  const nextDisabled = page >= totalPages;

  function control(
    target: number,
    disabled: boolean,
    label: React.ReactNode,
    ariaLabel: string,
  ) {
    if (onChange) {
      return (
        <button
          type="button"
          onClick={() => onChange(target)}
          disabled={disabled}
          aria-label={ariaLabel}
          className={disabled ? disabledItem : idleItem}
        >
          {label}
        </button>
      );
    }
    if (disabled || !basePath) {
      return (
        <span aria-hidden className={disabled ? disabledItem : idleItem}>
          {label}
        </span>
      );
    }
    return (
      <Link href={`${basePath}${target}`} aria-label={ariaLabel} className={idleItem}>
        {label}
      </Link>
    );
  }

  function pageItem(target: number) {
    const active = target === page;
    if (onChange) {
      return (
        <button
          type="button"
          key={target}
          onClick={() => onChange(target)}
          aria-label={`Page ${target}`}
          aria-current={active ? "page" : undefined}
          className={active ? activeItem : idleItem}
        >
          {target}
        </button>
      );
    }
    if (!basePath) {
      return (
        <span key={target} className={active ? activeItem : idleItem} aria-current={active ? "page" : undefined}>
          {target}
        </span>
      );
    }
    return (
      <Link
        key={target}
        href={`${basePath}${target}`}
        aria-label={`Page ${target}`}
        aria-current={active ? "page" : undefined}
        className={active ? activeItem : idleItem}
      >
        {target}
      </Link>
    );
  }

  return (
    <nav className={`flex flex-wrap items-center gap-1 ${className}`} aria-label="Pagination">
      {control(
        page - 1,
        previousDisabled,
        <ChevronLeft className="h-3.5 w-3.5" />,
        "Previous page",
      )}
      {pageWindow(page, totalPages).map((entry, index) =>
        entry === "gap" ? (
          <span key={`gap-${index}`} className="px-1 text-[11px] text-ink-600">
            …
          </span>
        ) : (
          pageItem(entry)
        ),
      )}
      {control(
        page + 1,
        nextDisabled,
        <ChevronRight className="h-3.5 w-3.5" />,
        "Next page",
      )}
    </nav>
  );
}
