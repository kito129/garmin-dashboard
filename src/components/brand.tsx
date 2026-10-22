import { cn } from "@/lib/utils";

export const APP_NAME = "Risotto Racing Coach";
export const APP_SHORT_NAME = "RRC";

// The club mark: italic "RRC" in club amber on black, as in the Risotto Racing Club logo.
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "bg-brand-ink text-brand inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-black tracking-tighter italic",
        className,
      )}
      aria-hidden
    >
      RRC
    </span>
  );
}
