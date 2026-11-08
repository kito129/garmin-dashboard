"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useGoalComparison, useRefreshPlanning } from "@/hooks/use-planning";
import { fetchJson } from "@/lib/api";
import { formatDate, formatDistance, formatDuration, formatPace } from "@/lib/metrics/units";
import type { Goal } from "@/lib/contract/plans";
import type { ReferenceSource } from "@/lib/training/goal-reference";

const SOURCE_LABEL: Record<ReferenceSource, string> = {
  chosen: "Measured against",
  suggested: "Earlier edition",
  "best-similar": "Best similar race",
};

const signed = (seconds: number) => `${seconds > 0 ? "−" : "+"}${formatDuration(Math.abs(seconds))}`;

// A goal read against the race it is measured by: what it took, what the target asks, form then and now.
export function GoalComparison({ goal }: { goal: Goal }) {
  const { data: c } = useGoalComparison(goal.id);
  const refresh = useRefreshPlanning();
  const setGoal = useMutation({
    mutationFn: (patch: Record<string, number | null>) =>
      fetchJson(`/api/goals/${goal.id}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: () => refresh(),
    onError: (e) => toast.error(e.message),
  });
  if (!c) return null;

  const { reference: r, target, form } = c;
  return (
    <div className="flex w-full flex-col gap-1 rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
      {r && c.source ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-foreground">{SOURCE_LABEL[c.source]}:</span>
          <span>
            {r.name ?? "Race"} · {formatDate(r.date)} · <b className="text-foreground">{formatDuration(r.timeS)}</b>
            {r.distanceM ? ` · ${formatDistance(r.distanceM)}` : ""}
            {r.elevGainM ? ` · +${Math.round(r.elevGainM)} m` : ""}
            {r.paceSPerKm ? ` · ${formatPace(1000 / r.paceSPerKm)}` : ""}
          </span>
          {c.source === "suggested" && c.reasons.length > 0 && <span className="italic">({c.reasons.join(", ")})</span>}
          {c.source !== "chosen" && (
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2 text-xs"
              disabled={setGoal.isPending}
              onClick={() => setGoal.mutate({ referenceActivityId: r.activityId })}
            >
              Use as reference
            </Button>
          )}
        </div>
      ) : (
        <span>No earlier race to measure this against yet.</span>
      )}
      {(target || c.predictedS) && (
        <div className="flex flex-wrap gap-x-3">
          {target && (
            <span>
              Target <b className="text-foreground">{formatDuration(target.timeS)}</b>
              {target.from === "notes" ? " (from the notes)" : ""}
              {c.gapS !== null && ` · ${signed(c.gapS)} on the reference`}
            </span>
          )}
          {c.predictedS && (
            <span>
              Your current form predicts <b className="text-foreground">{formatDuration(c.predictedS)}</b>
            </span>
          )}
        </div>
      )}
      {form && (
        <span>
          Form then: fitness {form.then.ctl ?? "–"}, VDOT {form.then.vdot ?? "–"} · now: fitness {form.now.ctl ?? "–"},
          VDOT {form.now.vdot ?? "–"}
        </span>
      )}
      {c.resultSuggestion && (
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">Race over</Badge>
          <span>
            {c.resultSuggestion.name ?? "Activity"} on {formatDate(c.resultSuggestion.startLocal)} looks like the
            result.
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-xs"
            disabled={setGoal.isPending}
            onClick={() => setGoal.mutate({ resultActivityId: c.resultSuggestion!.id })}
          >
            Link as the result
          </Button>
        </div>
      )}
    </div>
  );
}
