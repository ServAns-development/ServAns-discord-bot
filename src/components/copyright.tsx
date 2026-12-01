export function Copyright({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs text-ink-500 ${className}`}>
      © {new Date().getFullYear()}{" "}
      <a
        href="https://matumaka.com"
        target="_blank"
        rel="noreferrer"
        className="font-medium text-ink-300 underline decoration-white/20 underline-offset-2 transition-colors hover:text-white hover:decoration-white/50"
      >
        MatuMaKa
      </a>
      . All rights reserved. <span className="mx-1 text-ink-600">·</span>
      <a
        href="https://github.com/ServAns-development"
        target="_blank"
        rel="noreferrer"
        className="font-medium text-ink-300 underline decoration-white/20 underline-offset-2 transition-colors hover:text-white hover:decoration-white/50"
      >
        GitHub
      </a>{" "}
      <span className="mx-1 text-ink-600">·</span>
      <a
        href="https://discord.gg/zSnxhBAwR7"
        target="_blank"
        rel="noreferrer"
        className="font-medium text-ink-300 underline decoration-white/20 underline-offset-2 transition-colors hover:text-white hover:decoration-white/50"
      >
        Discord
      </a>
    </p>
  );
}
