import { cn } from "@/lib/utils";

import type { Stat } from "@/lib/contract/activities";

export type { Stat };

// A row of figures at a glance. No "use client": a server page and client cards both render it.
export function StatTiles({ stats, className }: { stats: Stat[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6", className)}>
      {stats.map((stat) => (
        <div key={stat.label} className="rounded-lg border bg-card p-3">
          <dt className="text-xs text-muted-foreground">{stat.label}</dt>
          <dd className="mt-1 text-xl font-semibold">{stat.value}</dd>
          {stat.sub && <dd className="mt-0.5 text-xs text-muted-foreground">{stat.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}
