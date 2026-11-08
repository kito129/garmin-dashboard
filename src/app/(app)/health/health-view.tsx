"use client";

import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { useMemo, useState } from "react";
import { DailyChart } from "@/components/charts/daily-chart";
import {
  EChart,
  axisStyle,
  baseOption,
  tooltipBase,
  useChartPalette,
  type EChartsOption,
} from "@/components/charts/echart";
import { tooltipRow } from "@/components/charts/stream-panels";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { fetchJson } from "@/lib/api";
import type { HealthDay } from "@/lib/queries/health";

const RANGES = { "30": "Last 30 days", "90": "Last 90 days", "180": "Last 6 months", "365": "Last 12 months" } as const;
type Range = keyof typeof RANGES;

type Key = Exclude<keyof HealthDay, "date" | "sleepQuality" | "hrvStatus">;

const values = (days: HealthDay[], key: Key) => days.map((d) => d[key]);
const hours = (seconds: number | null) => (seconds === null ? null : seconds / 3600);

function average(list: (number | null)[]): number | null {
  const present = list.filter((v): v is number => v !== null);
  return present.length ? present.reduce((a, b) => a + b, 0) / present.length : null;
}

function latest(days: HealthDay[], key: Key): { value: number; date: string } | null {
  for (let i = days.length - 1; i >= 0; i--) {
    const value = days[i][key];
    if (value !== null) return { value, date: days[i].date };
  }
  return null;
}

const hm = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}m`;
const int = (v: number) => String(Math.round(v));
const titleCase = (s: string | null) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ") : "");

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function ChartCard({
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

function Overview({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const last7 = days.slice(-7);
  const avg7 = (key: Key) => average(values(last7, key));
  const show = (v: number | null, f: (v: number) => string = int) => (v === null ? "–" : f(v));

  const rhr = latest(days, "restingHr");
  const hrv = latest(days, "hrvLastNight");
  const sleep = latest(days, "sleepSeconds");
  const sleepDay = sleep ? days.find((d) => d.date === sleep.date) : null;
  const bb = latest(days, "bodyBatteryMax");
  const stress = latest(days, "stressAvg");
  const steps = latest(days, "steps");
  const hrvDay = hrv ? days.find((d) => d.date === hrv.date) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Tile
          label="Resting heart rate"
          value={rhr ? `${rhr.value} bpm` : "–"}
          sub={`7-day avg ${show(avg7("restingHr"))}`}
        />
        <Tile
          label="HRV last night"
          value={hrv ? `${hrv.value} ms` : "–"}
          sub={
            hrvDay?.hrvStatus ? `${titleCase(hrvDay.hrvStatus)} · 7-day avg ${show(avg7("hrvLastNight"))}` : undefined
          }
        />
        <Tile
          label="Sleep last night"
          value={sleep ? hm(sleep.value / 3600) : "–"}
          sub={sleepDay?.sleepScore ? `Score ${sleepDay.sleepScore} · ${titleCase(sleepDay.sleepQuality)}` : undefined}
        />
        <Tile
          label="Body Battery high"
          value={bb ? String(bb.value) : "–"}
          sub={`7-day avg ${show(avg7("bodyBatteryMax"))}`}
        />
        <Tile
          label="Avg stress"
          value={stress ? String(stress.value) : "–"}
          sub={`7-day avg ${show(avg7("stressAvg"))}`}
        />
        <Tile
          label="Steps"
          value={steps ? steps.value.toLocaleString("en-GB") : "–"}
          sub={`7-day avg ${show(avg7("steps"), (v) => Math.round(v).toLocaleString("en-GB"))}`}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Resting heart rate">
          <DailyChart
            dates={dates}
            series={[{ name: "Resting HR", values: values(days, "restingHr"), color: palette.metric.hr }]}
            format={(v) => `${int(v)}`}
          />
        </ChartCard>
        <ChartCard title="HRV (nightly average, ms)">
          <DailyChart
            dates={dates}
            series={[{ name: "Last night", values: values(days, "hrvLastNight"), color: palette.health.hrv }]}
            band={{
              name: "Balanced range",
              low: values(days, "hrvBalancedLow"),
              high: values(days, "hrvBalancedUpper"),
              color: palette.health.hrv,
            }}
            format={int}
          />
        </ChartCard>
        <ChartCard title="Sleep score">
          <DailyChart
            dates={dates}
            series={[{ name: "Score", values: values(days, "sleepScore"), color: palette.sleep.deep }]}
            format={int}
            min={0}
            max={100}
          />
        </ChartCard>
        <ChartCard title="Average stress">
          <DailyChart
            dates={dates}
            series={[{ name: "Stress", values: values(days, "stressAvg"), color: palette.stress[2] }]}
            format={int}
            min={0}
          />
        </ChartCard>
      </div>
    </div>
  );
}

function Sleep({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const stage = (key: "deepSeconds" | "lightSeconds" | "remSeconds" | "awakeSeconds") => days.map((d) => hours(d[key]));
  const nights = days.filter((d) => d.sleepSeconds);
  const avg = (key: Key) => average(values(nights, key));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile
          label="Avg sleep"
          value={avg("sleepSeconds") ? hm(avg("sleepSeconds")! / 3600) : "–"}
          sub={`${nights.length} nights`}
        />
        <Tile label="Avg score" value={avg("sleepScore") ? int(avg("sleepScore")!) : "–"} />
        <Tile label="Avg deep" value={avg("deepSeconds") ? hm(avg("deepSeconds")! / 3600) : "–"} />
        <Tile label="Avg REM" value={avg("remSeconds") ? hm(avg("remSeconds")! / 3600) : "–"} />
      </div>
      <ChartCard title="Sleep stages" description="Hours per night">
        <DailyChart
          dates={dates}
          height={280}
          min={0}
          format={(v) => `${v.toFixed(1)}h`}
          series={[
            { name: "Deep", values: stage("deepSeconds"), color: palette.sleep.deep, type: "bar", stack: "sleep" },
            { name: "Light", values: stage("lightSeconds"), color: palette.sleep.light, type: "bar", stack: "sleep" },
            { name: "REM", values: stage("remSeconds"), color: palette.sleep.rem, type: "bar", stack: "sleep" },
            { name: "Awake", values: stage("awakeSeconds"), color: palette.sleep.awake, type: "bar", stack: "sleep" },
          ]}
        />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Sleep vs need" description="Hours slept and Garmin's sleep need for that night">
          <DailyChart
            dates={dates}
            min={0}
            format={(v) => `${v.toFixed(1)}h`}
            series={[
              { name: "Slept", values: days.map((d) => hours(d.sleepSeconds)), color: palette.sleep.deep },
              {
                name: "Need",
                values: days.map((d) => (d.sleepNeedMin === null ? null : d.sleepNeedMin / 60)),
                color: palette.muted,
              },
            ]}
          />
        </ChartCard>
        <ChartCard title="Heart rate during sleep">
          <DailyChart
            dates={dates}
            series={[{ name: "Avg HR asleep", values: values(days, "sleepAvgHr"), color: palette.metric.hr }]}
            format={int}
          />
        </ChartCard>
      </div>
    </div>
  );
}

function Hrv({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const statuses = days.reduce<Record<string, number>>((acc, d) => {
    if (d.hrvStatus) acc[d.hrvStatus] = (acc[d.hrvStatus] ?? 0) + 1;
    return acc;
  }, {});
  const last = latest(days, "hrvLastNight");
  const lastDay = last ? days.find((d) => d.date === last.date) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Last night" value={last ? `${last.value} ms` : "–"} sub={titleCase(lastDay?.hrvStatus ?? null)} />
        <Tile label="7-day average" value={lastDay?.hrvWeekly ? `${lastDay.hrvWeekly} ms` : "–"} />
        <Tile
          label="Balanced range"
          value={lastDay?.hrvBalancedLow ? `${lastDay.hrvBalancedLow}–${lastDay.hrvBalancedUpper} ms` : "–"}
        />
        <Tile
          label="Status in range"
          value={Object.keys(statuses).length ? `${statuses.BALANCED ?? 0} balanced` : "–"}
          sub={Object.entries(statuses)
            .filter(([s]) => s !== "BALANCED")
            .map(([s, n]) => `${n} ${titleCase(s).toLowerCase()}`)
            .join(" · ")}
        />
      </div>
      <ChartCard title="Nightly HRV" description="Last-night average and 7-day average against your balanced range">
        <DailyChart
          dates={dates}
          height={300}
          format={int}
          series={[
            { name: "Last night", values: values(days, "hrvLastNight"), color: palette.health.hrv },
            { name: "7-day avg", values: values(days, "hrvWeekly"), color: palette.health.hrvAvg },
          ]}
          band={{
            name: "Balanced range",
            low: values(days, "hrvBalancedLow"),
            high: values(days, "hrvBalancedUpper"),
            color: palette.health.hrv,
          }}
        />
      </ChartCard>
    </div>
  );
}

type DayDetail = {
  date: string;
  restingHr: number | null;
  heartRate: [number, number][];
  hrv: { time: string; value: number }[];
};

function IntradayHeart({ date }: { date: string }) {
  const palette = useChartPalette();
  const { data, isLoading, error } = useQuery({
    queryKey: ["health-day", date],
    queryFn: () => fetchJson<DayDetail>(`/api/health/day?date=${date}`),
    staleTime: 10 * 60_000,
  });

  const option = useMemo<EChartsOption | null>(() => {
    if (!data?.heartRate.length) return null;
    const axis = axisStyle(palette);
    return {
      ...baseOption(palette),
      grid: { left: 48, right: 16, top: 16, bottom: 28 },
      tooltip: {
        ...tooltipBase(palette),
        trigger: "axis",
        formatter: (params: unknown) => {
          const [p] = params as { value: [number, number] }[];
          return p
            ? `${format(p.value[0], "HH:mm")}${tooltipRow(palette.metric.hr, "Heart rate", `${p.value[1]} bpm`, palette)}`
            : "";
        },
      },
      xAxis: {
        type: "time",
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, formatter: "{HH}:{mm}" },
      },
      yAxis: { type: "value", scale: true, ...axis, axisLine: { show: false } },
      series: [
        {
          type: "line",
          data: data.heartRate,
          showSymbol: false,
          lineStyle: { width: 1.5, color: palette.metric.hr },
          itemStyle: { color: palette.metric.hr },
          markLine: data.restingHr
            ? {
                silent: true,
                symbol: "none",
                lineStyle: { color: palette.muted, type: "solid", width: 1 },
                label: { formatter: `Resting ${data.restingHr}`, color: palette.muted, position: "insideEndTop" },
                data: [{ yAxis: data.restingHr }],
              }
            : undefined,
        },
      ],
    };
  }, [data, palette]);

  if (isLoading) return <Skeleton className="h-[240px] w-full" />;
  if (error)
    return <p className="text-sm text-destructive">Could not load this day from Garmin: {String(error.message)}</p>;
  if (!option) return <p className="text-sm text-muted-foreground">No heart rate recorded on this day.</p>;
  return <EChart option={option} height={240} />;
}

function Heart({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const [day, setDay] = useState(() => format(subDays(new Date(), 1), "yyyy-MM-dd"));

  return (
    <div className="flex flex-col gap-4">
      {/* Daily max HR includes workouts and would flatten the resting trend, so it is not drawn here. */}
      <ChartCard title="Resting heart rate" description="Beats per minute, from Garmin's daily summary">
        <DailyChart
          dates={dates}
          height={280}
          format={int}
          series={[{ name: "Resting HR", values: values(days, "restingHr"), color: palette.metric.hr }]}
        />
      </ChartCard>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Heart rate through the day</CardTitle>
            <CardDescription>Loaded live from Garmin for the chosen day</CardDescription>
          </div>
          <Input
            type="date"
            value={day}
            max={format(new Date(), "yyyy-MM-dd")}
            onChange={(event) => event.target.value && setDay(event.target.value)}
            className="w-44"
            aria-label="Day"
          />
        </CardHeader>
        <CardContent>
          <IntradayHeart date={day} />
        </CardContent>
      </Card>
    </div>
  );
}

function StressBattery({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const h = (key: Key) => days.map((d) => (d[key] === null ? null : d[key]! / 60));
  const [rest, low, medium, high] = palette.stress;

  return (
    <div className="flex flex-col gap-4">
      <ChartCard title="Stress by level" description="Hours per day at each stress level">
        <DailyChart
          dates={dates}
          height={280}
          min={0}
          format={(v) => `${v.toFixed(1)}h`}
          series={[
            { name: "Rest", values: h("stressRestMin"), color: rest, type: "bar", stack: "stress" },
            { name: "Low", values: h("stressLowMin"), color: low, type: "bar", stack: "stress" },
            { name: "Medium", values: h("stressMediumMin"), color: medium, type: "bar", stack: "stress" },
            { name: "High", values: h("stressHighMin"), color: high, type: "bar", stack: "stress" },
          ]}
        />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Body Battery" description="Daily range from lowest to highest">
          <DailyChart
            dates={dates}
            min={0}
            max={100}
            format={int}
            series={[{ name: "Highest", values: values(days, "bodyBatteryMax"), color: palette.health.battery }]}
            band={{
              name: "Daily range",
              low: values(days, "bodyBatteryMin"),
              high: values(days, "bodyBatteryMax"),
              color: palette.health.battery,
            }}
          />
        </ChartCard>
        <ChartCard title="Body Battery charged">
          <DailyChart
            dates={dates}
            min={0}
            format={int}
            series={[
              {
                name: "Charged",
                values: values(days, "bodyBatteryCharged"),
                color: palette.health.battery,
                type: "bar",
              },
            ]}
          />
        </ChartCard>
      </div>
    </div>
  );
}

function ActivityBody({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const stepsGoal = latest(days, "stepsGoal")?.value;
  const intensityGoal = latest(days, "intensityGoal")?.value;
  const weights = days.filter((d) => d.weightKg !== null);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Steps">
          <DailyChart
            dates={dates}
            min={0}
            format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)}k` : int(v))}
            series={[{ name: "Steps", values: values(days, "steps"), color: palette.health.steps, type: "bar" }]}
            goal={stepsGoal ? { value: stepsGoal, label: `Goal ${stepsGoal.toLocaleString("en-GB")}` } : undefined}
          />
        </ChartCard>
        <ChartCard
          title="Intensity minutes"
          description={intensityGoal ? `Weekly goal ${intensityGoal} min` : undefined}
        >
          <DailyChart
            dates={dates}
            min={0}
            format={int}
            series={[
              {
                name: "Moderate",
                values: values(days, "intensityModerate"),
                color: palette.intensity.moderate,
                type: "bar",
                stack: "im",
              },
              {
                name: "Vigorous",
                values: values(days, "intensityVigorous"),
                color: palette.intensity.high,
                type: "bar",
                stack: "im",
              },
            ]}
          />
        </ChartCard>
        <ChartCard title="Respiration (breaths/min)">
          <DailyChart
            dates={dates}
            format={int}
            series={[
              { name: "Avg respiration", values: values(days, "respirationAvg"), color: palette.health.respiration },
            ]}
          />
        </ChartCard>
        <ChartCard title="Blood oxygen (SpO₂ %)">
          <DailyChart
            dates={dates}
            format={int}
            series={[{ name: "Avg SpO₂", values: values(days, "spo2Avg"), color: palette.health.spo2 }]}
          />
        </ChartCard>
      </div>
      <ChartCard
        title="Weight"
        description={weights.length ? `${weights.length} weigh-ins in this range` : "No weigh-ins in this range"}
      >
        {weights.length > 0 && (
          <DailyChart
            dates={weights.map((d) => d.date)}
            format={(v) => `${v.toFixed(1)} kg`}
            series={[{ name: "Weight", values: values(weights, "weightKg"), color: palette.health.weight }]}
          />
        )}
      </ChartCard>
    </div>
  );
}

export function HealthView() {
  const [range, setRange] = useLocalStorage<Range>("health.range", "90");
  const [tab, setTab] = useLocalStorage<string>("health.tab", "overview");
  const {
    data = [],
    isLoading,
    isFetching,
  } = useQuery({
    queryKey: ["health", range],
    queryFn: () => fetchJson<HealthDay[]>(`/api/health?days=${range}`),
    placeholderData: (previous) => previous,
  });

  return (
    <>
      <PageHeader title="Health" description="Daily wellness data from Garmin Connect">
        <Select value={range} onValueChange={(value) => setRange(value as Range)}>
          <SelectTrigger className="w-40" aria-label="Date range">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(RANGES).map(([key, label]) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PageHeader>
      <div className="p-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-4 flex-wrap">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="sleep">Sleep</TabsTrigger>
            <TabsTrigger value="hrv">HRV</TabsTrigger>
            <TabsTrigger value="heart">Heart</TabsTrigger>
            <TabsTrigger value="stress">Stress &amp; Body Battery</TabsTrigger>
            <TabsTrigger value="body">Activity &amp; body</TabsTrigger>
          </TabsList>
          {isLoading ? (
            <Skeleton className="h-96 w-full" />
          ) : (
            // Refetching keeps the previous charts, slightly dimmed, instead of flashing a skeleton.
            <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"}>
              <TabsContent value="overview">
                <Overview days={data} />
              </TabsContent>
              <TabsContent value="sleep">
                <Sleep days={data} />
              </TabsContent>
              <TabsContent value="hrv">
                <Hrv days={data} />
              </TabsContent>
              <TabsContent value="heart">
                <Heart days={data} />
              </TabsContent>
              <TabsContent value="stress">
                <StressBattery days={data} />
              </TabsContent>
              <TabsContent value="body">
                <ActivityBody days={data} />
              </TabsContent>
            </div>
          )}
        </Tabs>
      </div>
    </>
  );
}
