"use client";

import { X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useChartPalette } from "@/components/charts/echart";
import type { XMode } from "@/components/charts/stream-panels";
import { PageHeader } from "@/components/page-header";
import { SportIcon } from "@/components/sport";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Streams } from "@/lib/fit/parse";
import { hasRoute, type Sport } from "@/lib/metrics/sport";
import type { Split } from "@/lib/metrics/splits";
import { formatDate } from "@/lib/metrics/units";
import type { Zone } from "@/lib/metrics/zones";
import { Key, OverlayChart, SplitsCompare, ZonesCompare } from "./compare-panels";
import { AddActivity } from "./compare-picker";
import { CompareStats } from "./compare-stats";

const RouteMap = dynamic(() => import("../activities/[id]/route-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-[360px] w-full" />,
});

export type CompareItem = {
  id: number;
  name: string;
  sport: Sport;
  typeKey: string;
  startLocal: string;
  stats: {
    distanceM: number | null;
    movingS: number | null;
    avgSpeedMps: number | null;
    gapMps: number | null;
    elevGainM: number | null;
    avgHr: number | null;
    maxHr: number | null;
    avgPowerW: number | null;
    avgCadence: number | null;
    trainingLoad: number | null;
    aerobicTe: number | null;
    calories: number | null;
  };
  streams: Streams | null;
  splits: Split[];
  hrZones: Zone[] | null;
};

// HTML marks use CSS tokens so server and client render the same markup in either theme;
// the canvas chart and the map take the hex values from the chart palette.
const cssColors = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

export function CompareView({ items, sport, splitEvery }: { items: CompareItem[]; sport: Sport; splitEvery: number }) {
  const router = useRouter();
  const palette = useChartPalette();
  const colors = cssColors;
  const route = hasRoute(sport);
  const [mode, setMode] = useState<XMode>(route ? "distance" : "time");

  const setIds = (ids: number[]) => router.push(`/compare?ids=${ids.join(",")}`);

  const tracks = items
    .map((item, i) => ({ item, color: palette.series[i] }))
    .filter(({ item }) => item.streams?.lat?.some((v) => v !== null))
    .map(({ item, color }) => ({ color, lat: item.streams!.lat!, lon: item.streams!.lon! }));

  return (
    <>
      <PageHeader title="Compare" description="The first activity is the reference for the deltas">
        <AddActivity items={items} onAdd={(id) => setIds([...items.map((i) => i.id), id])} />
      </PageHeader>

      <div className="flex flex-col gap-4 p-4">
        <ul className="flex flex-wrap gap-2" aria-label="Activities in this comparison">
          {items.map((item, i) => (
            <li key={item.id} className="bg-card flex items-center gap-2 rounded-lg border py-1.5 pr-1 pl-3 text-sm">
              <Key color={colors[i]} />
              <SportIcon sport={item.sport} />
              <Link href={`/activities/${item.id}`} className="font-medium hover:underline">
                {item.name}
              </Link>
              <span className="text-muted-foreground">{formatDate(item.startLocal)}</span>
              {i === 0 && <span className="text-muted-foreground text-xs">(reference)</span>}
              <Button
                size="icon"
                variant="ghost"
                className="size-7"
                aria-label={`Remove ${item.name}`}
                onClick={() => setIds(items.filter((x) => x.id !== item.id).map((x) => x.id))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>

        {items.length < 2 ? (
          <p className="text-muted-foreground text-sm">Add at least one more activity to compare.</p>
        ) : (
          <>
            <CompareStats items={items} sport={sport} colors={colors} />

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle>Data</CardTitle>
                {route && (
                  <ToggleGroup
                    type="single"
                    size="sm"
                    variant="outline"
                    value={mode}
                    onValueChange={(value) => value && setMode(value as XMode)}
                    aria-label="Align by"
                  >
                    <ToggleGroupItem value="distance">By distance</ToggleGroupItem>
                    <ToggleGroupItem value="time">By moving time</ToggleGroupItem>
                  </ToggleGroup>
                )}
              </CardHeader>
              <CardContent>
                <OverlayChart items={items} colors={palette.series} sport={sport} mode={mode} />
              </CardContent>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              {tracks.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Routes</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <RouteMap tracks={tracks} />
                  </CardContent>
                </Card>
              )}
              {items.some((item) => item.hrZones) && <ZonesCompare items={items} colors={colors} />}
            </div>

            <SplitsCompare items={items} colors={colors} sport={sport} every={splitEvery} />
          </>
        )}
      </div>
    </>
  );
}
