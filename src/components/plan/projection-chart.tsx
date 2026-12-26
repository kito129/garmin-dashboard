"use client";

import { useMemo } from "react";
import { ChartFrame, useDailyHeight } from "@/components/charts/chart-frame";
import { useChartPalette } from "@/components/charts/echart";
import { projectionOption } from "@/components/charts/projection-option";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlanProjection } from "@/hooks/use-plans";
import { useTouch } from "@/hooks/use-touch";
import { daysBetween, todayLocal } from "@/lib/dates";
import { formatDate } from "@/lib/metrics/units";
import type { PlanProjection } from "@/lib/contract/plans";

function RaceDayNote({ projection }: { projection: PlanProjection }) {
  const race = projection.raceDay!;
  const gapDays = projection.lastPlanned ? daysBetween(projection.lastPlanned, race.date) : null;
  if (gapDays === null || gapDays > 10) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing is planned in the {gapDays === null ? "time" : `${gapDays} days`} before {formatDate(race.date)}, so the
        race-day numbers would only show rest. Plan the final weeks to see where you would arrive.
      </p>
    );
  }
  const verdict =
    race.tsb >= 0
      ? "fresh for the race"
      : race.tsb < -10
        ? "still tired: the taper may be too short"
        : "slightly tired";
  return (
    <p className="text-sm text-muted-foreground">
      On {formatDate(race.date)} the plan would leave you at fitness{" "}
      <b className="text-foreground">{Math.round(race.ctl)}</b>, fatigue{" "}
      <b className="text-foreground">{Math.round(race.atl)}</b> and form{" "}
      <b className="text-foreground">{Math.round(race.tsb)}</b>: {verdict}. Planned load is estimated from your own
      sessions.
    </p>
  );
}

// Fitness, fatigue and form so far (solid) and as the plan would take them (dashed).
export function ProjectionChart({ planId, raceName }: { planId: number; raceName?: string }) {
  const palette = useChartPalette();
  const touch = useTouch();
  const today = todayLocal();
  const frameHeight = useDailyHeight(280);
  const { data, isLoading } = usePlanProjection(planId);
  const option = useMemo(
    () => (data ? projectionOption({ projection: data, today, raceName, palette, touch }) : null),
    [data, today, raceName, palette, touch],
  );
  // `!data` and `!option` narrow the types below; `isLoading` alone would not.
  if (isLoading || !data || !option) return <Skeleton className="w-full" style={{ height: frameHeight }} />;
  if (!data.days.length) return <p className="text-sm text-muted-foreground">No training load yet.</p>;

  return (
    <div className="flex flex-col gap-2">
      <ChartFrame option={option} height={frameHeight} zoom={false} fullscreen={false} />
      {data.raceDay && <RaceDayNote projection={data} />}
      {!data.lastPlanned && (
        <p className="text-sm text-muted-foreground">
          No sessions are planned after today, so the dashed lines show rest.
        </p>
      )}
    </div>
  );
}
