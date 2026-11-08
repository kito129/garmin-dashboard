import { ExternalLink, GitCompareArrows } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { SportLabel } from "@/components/sport";
import { type Stat, StatTiles } from "@/components/stat-tiles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { aiConfig } from "@/lib/ai/config";
import { activityInsightState } from "@/lib/ai/feedback";
import { findSimilar, MAX_COMPARE } from "@/lib/metrics/compare";
import { hasRoute } from "@/lib/metrics/sport";
import {
  formatDate,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPace,
  formatSpeed,
  formatSportSpeed,
} from "@/lib/metrics/units";
import { hrZonesFromSummary, zonesFromFit } from "@/lib/metrics/zones";
import { listActivities } from "@/lib/queries/activities";
import { getNote, getPadel } from "@/lib/queries/annotations";
import { type ActivityDetail, type Fields, getActivityDetail } from "@/lib/queries/activity-detail";
import { ActivityCharts } from "./activity-charts";
import { NotesCard, PadelScoreCard } from "./annotations";
import { AskCoachButton } from "./ask-coach-button";
import { CoachCard } from "./coach-card";
import { LapsTable, ZonesCard } from "./sections";

const n = (raw: Fields, key: string) => (typeof raw[key] === "number" ? (raw[key] as number) : null);

const BEST_EFFORTS: [string, string][] = [
  ["fastestSplit_1000", "1 km"],
  ["fastestSplit_1609", "1 mile"],
  ["fastestSplit_5000", "5 km"],
  ["fastestSplit_10000", "10 km"],
  ["fastestSplit_21098", "Half marathon"],
  ["fastestSplit_42195", "Marathon"],
];

const label = (value: unknown) =>
  typeof value === "string"
    ? value
        .toLowerCase()
        .split("_")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ")
    : undefined;

function buildStats({ activity: a, raw }: ActivityDetail): Stat[] {
  const stats: Stat[] = [];
  const sport = a.sport;
  const time = a.movingS ?? a.durationS;

  if (a.distanceM) stats.push({ label: "Distance", value: formatDistance(a.distanceM) });
  stats.push({
    label: "Moving time",
    value: formatDuration(time),
    sub: a.elapsedS && time && a.elapsedS - time > 60 ? `${formatDuration(a.elapsedS)} elapsed` : undefined,
  });
  if (sport === "running" || sport === "hiking") {
    stats.push({ label: "Avg pace", value: formatPace(a.avgSpeedMps), sub: `best ${formatPace(a.maxSpeedMps)}` });
  } else if (sport === "swimming") {
    stats.push({ label: "Avg pace", value: formatPace(a.avgSpeedMps, 100) });
  } else if (sport === "cycling" || sport === "other") {
    stats.push({ label: "Avg speed", value: formatSpeed(a.avgSpeedMps), sub: `max ${formatSpeed(a.maxSpeedMps)}` });
  }
  if (hasRoute(sport) && a.elevGainM !== null) {
    stats.push({
      label: "Elevation gain",
      value: formatNumber(a.elevGainM, 0, " m"),
      sub: `−${formatNumber(a.elevLossM, 0, " m")}`,
    });
  }
  if (a.avgHr)
    stats.push({
      label: "Avg heart rate",
      value: formatNumber(a.avgHr, 0, " bpm"),
      sub: `max ${formatNumber(a.maxHr, 0)}`,
    });
  if (a.avgPowerW)
    stats.push({
      label: "Avg power",
      value: formatNumber(a.avgPowerW, 0, " W"),
      sub: a.normPowerW ? `NP ${Math.round(a.normPowerW)} W` : undefined,
    });
  if (a.avgCadence && sport !== "racket") {
    stats.push({ label: "Cadence", value: formatNumber(a.avgCadence, 0, sport === "cycling" ? " rpm" : " spm") });
  }
  if (sport === "running") {
    const gap = n(raw, "avgGradeAdjustedSpeed");
    if (gap) stats.push({ label: "Grade adjusted pace", value: formatPace(gap) });
    const gct = n(raw, "avgGroundContactTime");
    if (gct) {
      stats.push({
        label: "Running dynamics",
        value: `${Math.round(gct)} ms`,
        sub: [
          n(raw, "avgVerticalOscillation") && `VO ${formatNumber(n(raw, "avgVerticalOscillation"), 1, " cm")}`,
          n(raw, "avgVerticalRatio") && `VR ${formatNumber(n(raw, "avgVerticalRatio"), 1, "%")}`,
          n(raw, "avgStrideLength") && `stride ${formatNumber(n(raw, "avgStrideLength")! / 100, 2, " m")}`,
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }
  }
  if (sport === "swimming") {
    if (n(raw, "averageSwolf")) stats.push({ label: "SWOLF", value: formatNumber(n(raw, "averageSwolf"), 0) });
    if (n(raw, "poolLength"))
      stats.push({
        label: "Pool",
        value: formatNumber(n(raw, "poolLength"), 0, " m"),
        sub: `${formatNumber(n(raw, "avgStrokes"), 1)} strokes/length`,
      });
  }
  if (a.trainingLoad !== null) {
    stats.push({
      label: "Training load",
      value: formatNumber(a.trainingLoad, 0),
      sub: `TE ${formatNumber(a.aerobicTe, 1)} aerobic · ${formatNumber(a.anaerobicTe, 1)} anaerobic`,
    });
  }
  if (a.calories) stats.push({ label: "Calories", value: formatNumber(a.calories, 0, " kcal") });
  const effect = label(raw.trainingEffectLabel);
  if (effect) stats.push({ label: "Primary benefit", value: effect });
  return stats;
}

export async function generateMetadata({ params }: PageProps<"/activities/[id]">): Promise<Metadata> {
  const { id } = await params;
  const detail = getActivityDetail(Number(id));
  return { title: detail?.activity.name ?? "Activity" };
}

export default async function ActivityPage({ params }: PageProps<"/activities/[id]">) {
  const { id } = await params;
  const detail = getActivityDetail(Number(id));
  if (!detail) notFound();

  const { activity: a, raw, streams, laps, timeInZone } = detail;
  const sport = a.sport;
  const zones = zonesFromFit(timeInZone);
  const hrZones = zones.hr ?? hrZonesFromSummary(raw);
  const bestEfforts = sport === "running" ? BEST_EFFORTS.filter(([key]) => n(raw, key)) : [];
  const all = listActivities();
  const similar = findSimilar(a, all);
  const insight = activityInsightState(detail, { all, language: aiConfig().language });
  const compareIds = [a.id, ...similar.slice(0, MAX_COMPARE - 1).map((s) => s.id)];

  return (
    <>
      <PageHeader
        title={a.name || "Untitled activity"}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2">
            <SportLabel sport={sport} typeKey={a.typeKey} />
            <span>· {formatDate(a.startLocal, true)}</span>
            {a.locationName && <span>· {a.locationName}</span>}
          </span>
        }
      >
        {similar.length > 0 && (
          <Button size="sm" asChild>
            <Link href={`/compare?ids=${compareIds.join(",")}`}>
              <GitCompareArrows />
              Compare with similar ({similar.length})
            </Link>
          </Button>
        )}
        <AskCoachButton activityId={a.id} />
        <Button variant="outline" size="sm" asChild>
          <a href={`https://connect.garmin.com/modern/activity/${a.id}`} target="_blank" rel="noreferrer">
            <ExternalLink />
            Garmin Connect
          </a>
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 p-4">
        <StatTiles stats={buildStats(detail)} />

        <CoachCard activityId={a.id} initial={insight} />

        <div className={`grid gap-4 ${sport === "racket" ? "lg:grid-cols-2" : ""}`}>
          {sport === "racket" && <PadelScoreCard activityId={a.id} initial={getPadel(a.id)} />}
          <NotesCard activityId={a.id} initial={getNote(a.id)} />
        </div>

        {typeof raw.description === "string" && raw.description && (
          <p className="border-l-2 pl-3 text-sm whitespace-pre-line text-muted-foreground">{raw.description}</p>
        )}

        {streams ? (
          <ActivityCharts streams={streams} sport={sport} typeKey={a.typeKey} distanceM={a.distanceM} />
        ) : (
          <Card>
            <CardContent className="py-6 text-sm text-muted-foreground">
              {a.fitStatus === "pending"
                ? "Detailed data is still downloading; it appears after the next sync."
                : "No detailed recording is available for this activity (for example an imported GPX)."}
            </CardContent>
          </Card>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          {hrZones && <ZonesCard title="Heart rate zones" zones={hrZones} unit="bpm" color="var(--metric-hr)" />}
          {zones.power && <ZonesCard title="Power zones" zones={zones.power} unit="W" color="var(--metric-power)" />}
          {bestEfforts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Best efforts in this run</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {bestEfforts.map(([key, name]) => {
                    const seconds = n(raw, key)!;
                    const meters = Number(key.split("_")[1]);
                    return (
                      <div key={key}>
                        <dt className="text-xs text-muted-foreground">{name}</dt>
                        <dd className="font-semibold">{formatDuration(seconds)}</dd>
                        <dd className="text-xs text-muted-foreground">
                          {formatSportSpeed("running", meters / seconds)}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </CardContent>
            </Card>
          )}
        </div>

        {laps.length > 1 && <LapsTable laps={laps} sport={sport} />}
      </div>
    </>
  );
}
