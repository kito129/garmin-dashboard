"use client";

import { useMemo } from "react";
import { planIntensityOption, planVolumeOption, weekColor } from "@/components/charts/plan-weeks-option";
import { EChart, useChartPalette } from "@/components/charts/echart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { todayLocal } from "@/lib/dates";
import { INTENSITIES } from "@/lib/training/estimate";
import type { PlanSummary } from "@/lib/training/plan-summary";
import { PHASE_LABEL, type Phase } from "@/lib/training/skeleton";

const VIEWS = {
  volume: {
    label: "Volume",
    description: "Planned time per week, by phase. The dark bar is what you did and the dashed line is the week's target.",
    option: planVolumeOption,
  },
  intensity: {
    label: "Intensity",
    description: "Planned time per week at each intensity, with the same colors as the Week tab.",
    option: planIntensityOption,
  },
} as const;
type View = keyof typeof VIEWS;

const PHASES: Phase[] = ["base", "build", "peak", "taper"];
const INTENSITY_NAME = { low: "Low", moderate: "Moderate", high: "High" } as const;

function Swatch({ color, dashed, narrow }: { color: string; dashed?: boolean; narrow?: boolean }) {
  return (
    <span
      aria-hidden
      className={narrow ? "inline-block h-2.5 w-1.5 rounded-[1px]" : "inline-block h-2.5 w-3.5 rounded-[2px]"}
      style={dashed ? { border: `1.5px dashed ${color}`, background: `${color}66` } : { background: color }}
    />
  );
}

// The plan week by week: how big each week is and what phase it belongs to, or how hard it is.
export function PlanWeeksCard({ summary, raceName }: { summary: PlanSummary; raceName?: string }) {
  const palette = useChartPalette();
  const [stored, setView] = useLocalStorage<string>("plan.overviewView", "volume");
  const view: View = stored === "intensity" ? "intensity" : "volume";
  const today = todayLocal();
  const option = useMemo(
    () => VIEWS[view].option({ summary, palette, today, raceName }),
    [view, summary, palette, today, raceName],
  );

  const { weeks } = summary;
  const nothing = weeks.every((w) => w.plannedS === 0 && w.targetS === null);
  const phases = PHASES.filter((p) => weeks.some((w) => w.phase === p));

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-x-4 gap-y-2">
        {/* The description changes with the view; a minimum height keeps the card from jumping. */}
        <div className="flex min-w-[16rem] flex-1 flex-col gap-1.5 sm:min-h-[4.5rem]">
          <CardTitle>Plan structure</CardTitle>
          <CardDescription>{VIEWS[view].description}</CardDescription>
        </div>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={view}
          onValueChange={(v) => v && setView(v)}
          aria-label="Plan chart view"
        >
          {(Object.keys(VIEWS) as View[]).map((key) => (
            <ToggleGroupItem key={key} value={key}>
              {VIEWS[key].label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {nothing ? (
          <p className="text-muted-foreground text-sm">No sessions are planned yet. Add workouts in the Week tab.</p>
        ) : (
          <>
            <EChart option={option} height={320} />
            <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {view === "volume" ? (
                <>
                  {phases.map((p) => (
                    <li key={p} className="flex items-center gap-1.5">
                      <Swatch color={weekColor({ phase: p }, palette)} />
                      {PHASE_LABEL[p]}
                    </li>
                  ))}
                  {!phases.length && (
                    <li className="flex items-center gap-1.5">
                      <Swatch color={weekColor({ phase: null }, palette)} />
                      Planned
                    </li>
                  )}
                  <li className="flex items-center gap-1.5">
                    <Swatch color={palette.text} narrow />
                    Done
                  </li>
                  {weeks.some((w) => w.targetS !== null) && (
                    <li className="flex items-center gap-1.5">
                      <span aria-hidden className="inline-block w-4 border-t-[1.5px] border-dashed" style={{ borderColor: palette.text }} />
                      Target
                    </li>
                  )}
                  {weeks.some((w) => w.cutback) && (
                    <li className="flex items-center gap-1.5">
                      <Swatch color={palette.textSecondary} dashed />
                      Easier week
                    </li>
                  )}
                </>
              ) : (
                INTENSITIES.map((k) => (
                  <li key={k} className="flex items-center gap-1.5">
                    <Swatch color={palette.intensity[k]} />
                    {INTENSITY_NAME[k]}
                  </li>
                ))
              )}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
