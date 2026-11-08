"use client";

import { SplitsBarChart } from "./splits-bar-chart";
import {
  splitBarSpec,
  type SplitBarMetric,
} from "@/components/charts/splits-bars";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Split } from "@/lib/metrics/splits";

// Pool swims record pace and heart rate per lap; the other bar metrics (power, cadence) don't apply.
const TABS: SplitBarMetric[] = ["pace", "hr"];

// One horizontal bar per swim lap, the pool counterpart of the run splits bars. The bars are labelled with the
// lap number of the table beside them, so rest laps leave gaps (1, 3, 5, ...).
export function SwimLapBars({ laps }: { laps: Split[] }) {
  const tabs = TABS.flatMap((metric) => {
    const spec = splitBarSpec(metric, "swimming");
    return spec && laps.some((lap) => spec.value(lap) !== null)
      ? [{ metric, spec }]
      : [];
  });
  if (!tabs.length) return null;

  return (
    <Tabs defaultValue={tabs[0].metric} className="min-w-0">
      <TabsList>
        {tabs.map(({ metric, spec }) => (
          <TabsTrigger key={metric} value={metric}>
            {spec.name}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map(({ metric, spec }) => (
        <TabsContent key={metric} value={metric}>
          <p className="text-muted-foreground mb-1 text-xs font-medium">
            {spec.caption}
          </p>
          <SplitsBarChart splits={laps} sport="swimming" metric={metric} />
        </TabsContent>
      ))}
    </Tabs>
  );
}
