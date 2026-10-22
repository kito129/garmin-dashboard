import {
  Bike,
  CircleDot,
  Dumbbell,
  Flower2,
  Footprints,
  type LucideIcon,
  Mountain,
  Waves,
  Activity,
} from "lucide-react";
import { SPORT_LABELS, type Sport } from "@/lib/metrics/sport";
import { typeLabel } from "@/lib/metrics/sport";
import { cn } from "@/lib/utils";

export const SPORT_ICONS: Record<Sport, LucideIcon> = {
  running: Footprints,
  cycling: Bike,
  hiking: Mountain,
  racket: CircleDot,
  swimming: Waves,
  strength: Dumbbell,
  mindbody: Flower2,
  other: Activity,
};

export const sportColor = (sport: Sport | string) => `var(--sport-${sport})`;

// Icon tinted with the sport color; identity is never carried by color alone, so the label or a
// tooltip always accompanies it.
export function SportIcon({ sport, className }: { sport: Sport; className?: string }) {
  const Icon = SPORT_ICONS[sport] ?? Activity;
  return <Icon className={cn("size-4 shrink-0", className)} style={{ color: sportColor(sport) }} aria-hidden />;
}

export function SportLabel({ sport, typeKey }: { sport: Sport; typeKey?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <SportIcon sport={sport} />
      <span>{typeKey ? typeLabel(typeKey) : SPORT_LABELS[sport]}</span>
    </span>
  );
}
