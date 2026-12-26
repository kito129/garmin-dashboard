"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { DailyChart } from "@/components/charts/daily-chart";
import { useChartPalette } from "@/components/charts/echart";
import { SportIcon } from "@/components/sport";
import { FitnessCharts, TrainingCalendar, VolumeChart } from "@/components/training/charts";
import { Skeleton } from "@/components/ui/skeleton";
import { searchQuery } from "@/hooks/use-activities";
import { bestEffortsQuery } from "@/hooks/use-best-efforts";
import { useHealth } from "@/hooks/use-health";
import { trendsQuery } from "@/hooks/use-trends";
import { addDays, todayLocal } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";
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

export function WeekWidget() {
  const today = todayLocal();
  const thisWeek = periodStart(today, "week");
  // This week has no upper bound; last week ends the day before this one starts. Only the totals are read.
  const now = useQuery(searchQuery({ from: thisWeek, limit: 1 }));
  const before = useQuery(
    searchQuery({ from: periodStart(addDays(today, -7), "week"), to: addDays(thisWeek, -1), limit: 1 }),
  );
  if (!now.data || !before.data) return <Loading />;
  const km = (m: number) => (m > 0 ? formatDistance(m) : "0 km");
  const [cur, prev] = [now.data.totals, before.data.totals];
  return (
    <div className="grid grid-cols-2 gap-4">
      <Stat label="Sessions" value={String(cur.count)} sub={`last week ${prev.count}`} />
      <Stat label="Time" value={formatHours(cur.time)} sub={`last week ${formatHours(prev.time)}`} />
      <Stat label="Distance" value={km(cur.distance)} sub={`last week ${km(prev.distance)}`} />
      <Stat label="Training load" value={String(Math.round(cur.load))} sub={`last week ${Math.round(prev.load)}`} />
    </div>
  );
}

const showsDistance = (a: ActivityListItem) => Boolean(a.distanceM) && (hasRoute(a.sport) || a.sport === "swimming");

export function RecentWidget() {
  const { data } = useQuery(searchQuery({ limit: 6 }));
  if (!data) return <Loading />;
  return (
    <ul className="flex flex-col divide-y text-sm">
      {data.rows.map((a) => (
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
  const { data } = useQuery(bestEffortsQuery({ to: todayLocal() }));
  if (!data) return <Loading />;
  const bests = data.bests.filter((b) => b.best);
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
  const today = todayLocal();
  const from = periodStart(addDays(today, -7 * 11), "week");
  const { data } = useQuery(trendsQuery({ from, to: today, sport: "all", period: "week", metric: "time" }));
  if (!data) return <Loading />;
  return <VolumeChart volume={data.volume} metric="time" height={chartHeight} fixedHeight />;
}

export function FitnessWidget({ chartHeight }: WidgetProps) {
  const today = todayLocal();
  const { data } = useQuery(
    trendsQuery({ from: addDays(today, -90), to: today, sport: "all", period: "week", metric: "time" }),
  );
  if (!data) return <Loading />;
  return <FitnessCharts days={data.load} compact height={chartHeight} fixedHeight />;
}

export function CalendarWidget({ chartHeight }: WidgetProps) {
  const today = todayLocal();
  const from = addDays(today, -182);
  const { data } = useQuery(trendsQuery({ from, to: today, sport: "all", period: "week", metric: "time" }));
  if (!data) return <Loading />;
  return <TrainingCalendar calendar={data.calendar} from={from} to={today} height={chartHeight} fixedHeight />;
}

export function HrvWidget({ chartHeight }: WidgetProps) {
  const palette = useChartPalette();
  const { data } = useHealth(30);
  if (!data) return <Loading />;
  return (
    <DailyChart
      dates={data.map((d) => d.date)}
      height={chartHeight}
      fixedHeight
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
      fixedHeight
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
      fixedHeight
      format={(v) => String(Math.round(v))}
      series={[{ name: "Resting HR", values: data.map((d) => d.restingHr), color: palette.metric.hr }]}
    />
  );
}
