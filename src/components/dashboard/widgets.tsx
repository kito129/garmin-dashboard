"use client";

import { format, subDays } from "date-fns";
import Link from "next/link";
import { DailyChart } from "@/components/charts/daily-chart";
import { useChartPalette } from "@/components/charts/echart";
import { SportIcon } from "@/components/sport";
import { FitnessCharts, TrainingCalendar, VolumeChart } from "@/components/training/charts";
import { Skeleton } from "@/components/ui/skeleton";
import { useActivities } from "@/hooks/use-activities";
import { useHealth } from "@/hooks/use-health";
import { personalBests } from "@/lib/metrics/best-efforts";
import { calendarLoads, periodStart, trainingLoadSeries, volumeByPeriod } from "@/lib/metrics/load";
import { todayLocal } from "@/lib/dates";
import { hasRoute } from "@/lib/metrics/sport";
import {
  formatDate,
  formatDistance,
  formatDuration,
  formatHM,
  formatHours,
  formatPace,
  formatSportSpeed,
} from "@/lib/metrics/units";
import type { ActivityListItem } from "@/lib/contract/activities";
import type { HealthDay } from "@/lib/contract/health";

export type WidgetProps = { chartHeight: number };

const daysAgo = (n: number) => format(subDays(new Date(), n), "yyyy-MM-dd");

function Loading() {
  return <Skeleton className="h-full min-h-24 w-full" />;
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      <div className="truncate text-lg font-semibold">{value}</div>
      {sub && <div className="truncate text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function lastWith(days: HealthDay[], pick: (d: HealthDay) => number | null) {
  for (let i = days.length - 1; i >= 0; i--) if (pick(days[i]) !== null) return days[i];
  return null;
}

export function TodayWidget() {
  const { data } = useHealth(30);
  if (!data) return <Loading />;
  const rhr = lastWith(data, (d) => d.restingHr);
  const hrv = lastWith(data, (d) => d.hrvLastNight);
  const sleep = lastWith(data, (d) => d.sleepSeconds);
  const bb = lastWith(data, (d) => d.bodyBatteryMax);
  const stress = lastWith(data, (d) => d.stressAvg);
  const steps = lastWith(data, (d) => d.steps);
  const status = (s: string | null) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : undefined);
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
      <Stat label="Resting HR" value={rhr ? `${rhr.restingHr} bpm` : "–"} />
      <Stat label="HRV last night" value={hrv ? `${hrv.hrvLastNight} ms` : "–"} sub={status(hrv?.hrvStatus ?? null)} />
      <Stat
        label="Sleep"
        value={sleep ? formatHM(sleep.sleepSeconds) : "–"}
        sub={sleep?.sleepScore ? `Score ${sleep.sleepScore}` : undefined}
      />
      <Stat label="Body Battery high" value={bb ? String(bb.bodyBatteryMax) : "–"} />
      <Stat label="Avg stress" value={stress ? String(stress.stressAvg) : "–"} />
      <Stat label="Steps" value={steps ? steps.steps!.toLocaleString("en-GB") : "–"} />
    </div>
  );
}

function weekTotals(activities: ActivityListItem[], weekStart: string, weekEnd: string) {
  const list = activities.filter((a) => a.startLocal >= weekStart && a.startLocal < weekEnd);
  const sum = (pick: (a: ActivityListItem) => number | null) => list.reduce((t, a) => t + (pick(a) ?? 0), 0);
  return {
    count: list.length,
    time: sum((a) => a.movingS ?? a.durationS),
    distance: sum((a) => a.distanceM),
    load: sum((a) => a.trainingLoad),
  };
}

export function WeekWidget() {
  const { data } = useActivities();
  if (!data) return <Loading />;
  const thisWeek = periodStart(daysAgo(0), "week");
  const lastWeek = periodStart(daysAgo(7), "week");
  const now = weekTotals(data, thisWeek, "9999");
  const before = weekTotals(data, lastWeek, thisWeek);
  const km = (m: number) => (m > 0 ? formatDistance(m) : "0 km");
  return (
    <div className="grid grid-cols-2 gap-4">
      <Stat label="Sessions" value={String(now.count)} sub={`last week ${before.count}`} />
      <Stat label="Time" value={formatHours(now.time)} sub={`last week ${formatHours(before.time)}`} />
      <Stat label="Distance" value={km(now.distance)} sub={`last week ${km(before.distance)}`} />
      <Stat label="Training load" value={String(Math.round(now.load))} sub={`last week ${Math.round(before.load)}`} />
    </div>
  );
}

const showsDistance = (a: ActivityListItem) => Boolean(a.distanceM) && (hasRoute(a.sport) || a.sport === "swimming");

export function RecentWidget() {
  const { data } = useActivities();
  if (!data) return <Loading />;
  return (
    <ul className="flex flex-col divide-y text-sm">
      {data.slice(0, 6).map((a) => (
        <li key={a.id}>
          <Link
            href={`/activities/${a.id}`}
            className="-mx-2 flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/50"
          >
            <SportIcon sport={a.sport} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{a.name || "Untitled"}</span>
              <span className="block truncate text-xs text-muted-foreground">{formatDate(a.startLocal, true)}</span>
            </span>
            <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
              {/* Distance and pace only mean something for route sports and swims. */}
              {showsDistance(a) ? (
                <>
                  {formatDistance(a.distanceM)}
                  <br />
                  {formatSportSpeed(a.sport, a.avgSpeedMps)}
                </>
              ) : (
                formatDuration(a.movingS ?? a.durationS)
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function BestsWidget() {
  const { data } = useActivities();
  if (!data) return <Loading />;
  const bests = personalBests(data.filter((a) => a.sport === "running")).filter((b) => b.best);
  if (!bests.length) return <p className="text-sm text-muted-foreground">No running best efforts yet.</p>;
  return (
    <ul className="flex flex-col divide-y text-sm">
      {bests.map((b) => (
        <li key={b.key} className="flex items-baseline justify-between gap-2 py-1.5">
          <span className="font-medium">{b.label}</span>
          <span className="text-right">
            <span className="font-semibold tabular-nums">{formatDuration(b.seconds)}</span>
            <span className="ml-2 text-xs text-muted-foreground">{formatPace(b.meters / b.seconds!)}</span>
            <Link href={`/activities/${b.best!.id}`} className="block text-xs text-muted-foreground hover:underline">
              {formatDate(b.best!.startLocal)}
            </Link>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function VolumeWidget({ chartHeight }: WidgetProps) {
  const { data } = useActivities();
  if (!data) return <Loading />;
  const from = periodStart(daysAgo(7 * 11), "week");
  const inRange = data.filter((a) => a.startLocal >= from);
  const { periods, bySport } = volumeByPeriod(inRange, "week", "time", from, todayLocal());
  const volume = { periods, bySport: Object.fromEntries(bySport), count: inRange.length };
  return <VolumeChart volume={volume} metric="time" height={chartHeight} />;
}

export function FitnessWidget({ chartHeight }: WidgetProps) {
  const { data } = useActivities();
  if (!data) return <Loading />;
  const from = daysAgo(90);
  const days = trainingLoadSeries(data, todayLocal()).filter((d) => d.date >= from);
  return <FitnessCharts days={days} compact height={chartHeight} />;
}

export function CalendarWidget({ chartHeight }: WidgetProps) {
  const { data } = useActivities();
  if (!data) return <Loading />;
  const from = daysAgo(182);
  const calendar = calendarLoads(
    data.filter((a) => a.startLocal >= from),
    from,
  );
  return <TrainingCalendar calendar={calendar} from={from} to={todayLocal()} height={chartHeight} />;
}

export function HrvWidget({ chartHeight }: WidgetProps) {
  const palette = useChartPalette();
  const { data } = useHealth(30);
  if (!data) return <Loading />;
  return (
    <DailyChart
      dates={data.map((d) => d.date)}
      height={chartHeight}
      format={(v) => String(Math.round(v))}
      series={[{ name: "Last night", values: data.map((d) => d.hrvLastNight), color: palette.health.hrv }]}
      band={{
        name: "Balanced range",
        low: data.map((d) => d.hrvBalancedLow),
        high: data.map((d) => d.hrvBalancedUpper),
        color: palette.health.hrv,
      }}
    />
  );
}

export function SleepWidget({ chartHeight }: WidgetProps) {
  const palette = useChartPalette();
  const { data } = useHealth(30);
  if (!data) return <Loading />;
  const days = data.slice(-14);
  const h = (v: number | null) => (v === null ? null : v / 3600);
  return (
    <DailyChart
      dates={days.map((d) => d.date)}
      height={chartHeight}
      min={0}
      format={(v) => `${v.toFixed(1)}h`}
      series={[
        { name: "Deep", values: days.map((d) => h(d.deepSeconds)), color: palette.sleep.deep, type: "bar", stack: "s" },
        {
          name: "Light",
          values: days.map((d) => h(d.lightSeconds)),
          color: palette.sleep.light,
          type: "bar",
          stack: "s",
        },
        { name: "REM", values: days.map((d) => h(d.remSeconds)), color: palette.sleep.rem, type: "bar", stack: "s" },
        {
          name: "Awake",
          values: days.map((d) => h(d.awakeSeconds)),
          color: palette.sleep.awake,
          type: "bar",
          stack: "s",
        },
      ]}
    />
  );
}

export function RestingHrWidget({ chartHeight }: WidgetProps) {
  const palette = useChartPalette();
  const { data } = useHealth(90);
  if (!data) return <Loading />;
  return (
    <DailyChart
      dates={data.map((d) => d.date)}
      height={chartHeight}
      format={(v) => String(Math.round(v))}
      series={[{ name: "Resting HR", values: data.map((d) => d.restingHr), color: palette.metric.hr }]}
    />
  );
}
