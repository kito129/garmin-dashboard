"use client";

import { Flag, Pencil } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { daysBetween, todayLocal } from "@/lib/dates";
import { SPORT_LABELS } from "@/lib/metrics/sport";
import { formatDate, formatDuration } from "@/lib/metrics/units";
import type { Goal } from "@/lib/contract/plans";
import { GoalComparison } from "./goal-comparison";
import { GoalDialog } from "./goal-dialog";

function countdown(date: string): string {
  const days = daysBetween(todayLocal(), date);
  if (days < 0) return `${-days} days ago`;
  if (days === 0) return "today";
  if (days < 14) return `in ${days} days`;
  return `in ${Math.round(days / 7)} weeks`;
}

export function GoalsList({ goals, withPlanLink = false }: { goals: Goal[]; withPlanLink?: boolean }) {
  if (!goals.length)
    return <p className="text-sm text-muted-foreground">No goals yet. Add a race or event to train for.</p>;
  return (
    <ul className="flex flex-col divide-y text-sm">
      {goals.map((g) => (
        <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <Flag className="size-4 shrink-0 text-brand" aria-hidden />
          <span className="font-medium">{g.name}</span>
          <Badge variant={g.priority === "A" ? "default" : "secondary"}>{g.priority}</Badge>
          {g.dateStatus === "tentative" && <Badge variant="outline">date to be decided</Badge>}
          <span className="text-muted-foreground">
            {formatDate(g.eventDate)} · {countdown(g.eventDate)}
            {" · "}
            {g.sport === "multisport" ? "Multisport" : SPORT_LABELS[g.sport as keyof typeof SPORT_LABELS]}
            {g.distanceM ? ` · ${Number((g.distanceM / 1000).toFixed(1))} km` : ""}
            {g.elevGainM ? ` · +${Math.round(g.elevGainM)} m` : ""}
            {g.targetTimeS ? ` · target ${formatDuration(g.targetTimeS)}` : ""}
          </span>
          <span className="ml-auto flex gap-1">
            {withPlanLink && daysBetween(todayLocal(), g.eventDate) > 0 && (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/plan/new?goal=${g.id}`}>Plan for this</Link>
              </Button>
            )}
            <GoalDialog
              key={`${g.id}-${g.updatedAt}`}
              goal={g}
              trigger={
                <Button size="icon" variant="ghost" className="size-8" aria-label={`Edit ${g.name}`}>
                  <Pencil />
                </Button>
              }
            />
          </span>
          <GoalComparison goal={g} />
        </li>
      ))}
    </ul>
  );
}
