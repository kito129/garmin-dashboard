import { cn } from "@/lib/utils";

export const APP_NAME = "Risotto Racing Coach";
export const APP_SHORT_NAME = "RRC";
// Inlined at build time from package.json (see next.config.ts).
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";

// The club mark: italic "RRC" in club amber on black, as in the Risotto Racing Club logo.
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-ink text-[11px] font-black tracking-tighter text-brand italic",
        className,
      )}
      aria-hidden
    >
      RRC
    </span>
  );
}
