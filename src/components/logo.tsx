import Link from "next/link";
import { BrandMark } from "./brand-mark";

export function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2.5">
      <BrandMark className="h-7 w-7 transition-opacity group-hover:opacity-90" />
      {!compact && (
        <span className="text-[15px] font-semibold tracking-tight text-white">ServAns</span>
      )}
    </Link>
  );
}
