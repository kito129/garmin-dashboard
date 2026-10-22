import { GitCompareArrows } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { MAX_COMPARE, parseIds } from "@/lib/metrics/compare";
import { hasRoute } from "@/lib/metrics/sport";
import { computeSplits } from "@/lib/metrics/splits";
import { hrZonesFromSummary, zonesFromFit } from "@/lib/metrics/zones";
import { getActivityDetail } from "@/lib/queries/activity-detail";
import { CompareView, type CompareItem } from "./compare-view";

export const metadata: Metadata = { title: "Compare" };

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const ids = parseIds((await searchParams).ids);
  const details = ids.map((id) => getActivityDetail(id)).filter((d) => d !== null);

  if (details.length < 1) {
    return (
      <>
        <PageHeader title="Compare" />
        <EmptyState icon={GitCompareArrows} title="Pick activities to compare">
          <p>
            Tick up to {MAX_COMPARE} activities in the list, or open an activity and use “Compare with similar” to put
            the same route side by side over time.
          </p>
          <Button asChild className="mt-4">
            <Link href="/activities">Go to activities</Link>
          </Button>
        </EmptyState>
      </>
    );
  }

  // The first activity is the reference: its sport decides the metrics and split length.
  const sport = details[0].activity.sport;
  const splitEvery = sport === "cycling" ? 5000 : 1000;

  const items: CompareItem[] = details.map(({ activity: a, raw, streams, timeInZone }) => ({
    id: a.id,
    name: a.name || "Untitled",
    sport: a.sport,
    typeKey: a.typeKey,
    startLocal: a.startLocal,
    stats: {
      distanceM: a.distanceM,
      movingS: a.movingS ?? a.durationS,
      avgSpeedMps: a.avgSpeedMps,
      gapMps: typeof raw.avgGradeAdjustedSpeed === "number" ? raw.avgGradeAdjustedSpeed : null,
      elevGainM: a.elevGainM,
      avgHr: a.avgHr,
      maxHr: a.maxHr,
      avgPowerW: a.avgPowerW,
      avgCadence: a.avgCadence,
      trainingLoad: a.trainingLoad,
      aerobicTe: a.aerobicTe,
      calories: a.calories,
    },
    streams,
    splits: streams && hasRoute(sport) ? computeSplits(streams, splitEvery) : [],
    hrZones: zonesFromFit(timeInZone).hr ?? hrZonesFromSummary(raw),
  }));

  return <CompareView items={items} sport={sport} splitEvery={splitEvery} />;
}
