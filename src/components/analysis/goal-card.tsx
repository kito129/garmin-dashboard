"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useSaveYearlyGoal } from "@/hooks/use-analysis";
import type { GoalProgress } from "@/lib/contract/analysis";
import { formatNumber, formatPercent } from "@/lib/metrics/units";

// The yearly km goal of the year of the range's end: km so far against the share of the year gone,
// and where the pace leads. Not tied to the range.
export function GoalCard({ goal }: { goal: GoalProgress | null }) {
  const save = useSaveYearlyGoal();
  // Null until the user types, so the field follows the saved goal.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? (goal ? String(goal.goalKm) : "");
  const km = Number(text);
  const valid = text.trim() !== "" && Number.isFinite(km) && km > 0 && km <= 20000;
  const dirty = draft !== null && km !== goal?.goalKm;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Yearly goal{goal ? ` · ${goal.year}` : ""}</CardTitle>
        <CardDescription>Km run in the year against the share of the year that has passed.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) save.mutate(km, { onSuccess: () => setDraft(null) });
          }}
        >
          <Input
            type="number"
            inputMode="decimal"
            min={1}
            max={20000}
            step="any"
            className="w-28"
            aria-label="Yearly goal in km"
            placeholder="e.g. 800"
            value={text}
            onChange={(event) => setDraft(event.target.value)}
          />
          <span className="text-sm text-muted-foreground">km</span>
          <Button type="submit" size="sm" disabled={!valid || !dirty || save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
          {save.isSuccess && !dirty && <span className="text-sm text-muted-foreground">Saved</span>}
        </form>

        {goal ? (
          <div className="flex flex-col gap-2">
            <Progress value={Math.min(100, goal.share * 100)} className="h-2" aria-label="Share of the goal run" />
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span>
                <b>{formatNumber(goal.km, 0)}</b> of {formatNumber(goal.goalKm, 0)} km · {formatPercent(goal.share)}
              </span>
              <span className="text-muted-foreground">
                Year gone: {formatPercent(goal.expectedShare)} ({formatNumber(goal.goalKm * goal.expectedShare, 0)} km)
              </span>
              <span className="text-muted-foreground">Projected: {formatNumber(goal.projectedKm, 0)} km</span>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Set a goal to follow your progress through the year.</p>
        )}
      </CardContent>
    </Card>
  );
}
