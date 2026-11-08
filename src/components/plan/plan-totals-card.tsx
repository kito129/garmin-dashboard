import { format } from "date-fns";
import { type Stat, StatTiles } from "@/components/stat-tiles";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SPORT_LABELS } from "@/lib/metrics/sport";
import { formatDate, formatHours, formatMinutes, formatPercent } from "@/lib/metrics/units";
import type { PlanSummary } from "@/lib/training/plan-summary";

const shortDate = (date: string) => format(new Date(`${date}T12:00:00`), "d MMM");

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function planStats({ totals }: PlanSummary, weekCount: number): Stat[] {
  const { plannedWeeks, plannedS, sessions, plannedLoad, weeklyAvgS, peakWeek, longPeak } = totals;
  return [
    { label: "Planned time", value: formatHours(plannedS), sub: plural(weekCount, "week") },
    {
      label: "Sessions",
      value: String(sessions),
      sub: plannedWeeks ? `about ${(sessions / plannedWeeks).toFixed(1)} a week` : undefined,
    },
    { label: "Planned load", value: String(plannedLoad), sub: "estimated from your sessions" },
    {
      label: "Longest session",
      value: longPeak ? formatMinutes(longPeak.seconds) : "–",
      sub: longPeak ? `${SPORT_LABELS[longPeak.sport]} · ${formatDate(longPeak.date)}` : undefined,
    },
    {
      label: "Weekly average",
      value: plannedWeeks ? formatHours(weeklyAvgS) : "–",
      sub: plannedWeeks ? `over ${plural(plannedWeeks, "planned week")}` : undefined,
    },
    {
      label: "Biggest week",
      value: peakWeek ? formatHours(peakWeek.seconds) : "–",
      sub: peakWeek ? `week ${peakWeek.index} · ${shortDate(peakWeek.weekStart)}` : undefined,
    },
  ];
}

function soFarStats({ totals }: PlanSummary): Stat[] {
  const t = totals.toDate;
  const nothingDue = t.dueCount === 0;
  return [
    {
      label: "Adherence",
      value: formatPercent(t.adherence),
      sub: nothingDue ? "nothing due yet" : `${t.attended} of ${plural(t.dueCount, "session")} due`,
    },
    {
      label: "Execution",
      value: t.execution === null ? "–" : `${t.execution}%`,
      sub: "how well the done sessions went",
    },
    {
      label: "Load completed",
      value: formatPercent(t.loadCompletion),
      sub: `${t.actualLoad} of ${t.plannedLoad} planned, ${t.extraLoad} from extras`,
    },
    { label: "Done", value: formatHours(t.doneS), sub: `of ${formatHours(t.plannedS)} due so far` },
    {
      label: "Sessions",
      value: `${t.done}/${t.dueCount}`,
      sub:
        [
          t.substituted && `${t.substituted} stood in`,
          t.partial && `${t.partial} partial`,
          t.missed && `${t.missed} missed`,
        ]
          .filter(Boolean)
          .join(" · ") || "all done",
    },
    { label: "Key sessions", value: `${t.keySessions.done}/${t.keySessions.total}`, sub: "due so far" },
  ];
}

// The plan's volume and load at a glance, then how far along you are. No distance: workouts from
// templates and the AI coach have a duration and an intensity, not a length.
// `weekCount` is the plan's length in weeks as the rest of the Overview counts it.
export function PlanTotalsCard({ summary, weekCount }: { summary: PlanSummary; weekCount: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>The plan at a glance</CardTitle>
        <CardDescription>Totals over every planned week; skipped workouts are left out.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <StatTiles stats={planStats(summary, weekCount)} />
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">So far, against the work that is due</p>
          <StatTiles stats={soFarStats(summary)} className="xl:grid-cols-3" />
        </div>
      </CardContent>
    </Card>
  );
}
