import { cn } from "@/lib/utils";

export type Stat = { label: string; value: string; sub?: string };

// A row of figures at a glance. No "use client": a server page and client cards both render it.
export function StatTiles({ stats, className }: { stats: Stat[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6", className)}>
      {stats.map((stat) => (
        <div key={stat.label} className="bg-card rounded-lg border p-3">
          <dt className="text-muted-foreground text-xs">{stat.label}</dt>
          <dd className="mt-1 text-xl font-semibold">{stat.value}</dd>
          {stat.sub && <dd className="text-muted-foreground mt-0.5 text-xs">{stat.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}
