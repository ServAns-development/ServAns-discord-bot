export function BrandMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-[22%] border border-white/10 bg-white/[0.04] ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG brand asset stays crisp at any size. */}
      <img src="/assets/svg/icon_white.svg" alt="" aria-hidden="true" className="h-[58%] w-[58%]" />
    </span>
  );
}
