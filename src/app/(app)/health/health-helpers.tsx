"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HealthDay } from "@/lib/contract/health";

export type Key = Exclude<keyof HealthDay, "date" | "sleepQuality" | "hrvStatus">;

export const values = (days: HealthDay[], key: Key) => days.map((d) => d[key]);
export const hours = (seconds: number | null) => (seconds === null ? null : seconds / 3600);

export function average(list: (number | null)[]): number | null {
  const present = list.filter((v): v is number => v !== null);
  return present.length ? present.reduce((a, b) => a + b, 0) / present.length : null;
}

export function latest(days: HealthDay[], key: Key): { value: number; date: string } | null {
  for (let i = days.length - 1; i >= 0; i--) {
    const value = days[i][key];
    if (value !== null) return { value, date: days[i].date };
  }
  return null;
}

export const hm = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}m`;
export const int = (v: number) => String(Math.round(v));
export const titleCase = (s: string | null) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ") : "");

export function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function ChartCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
