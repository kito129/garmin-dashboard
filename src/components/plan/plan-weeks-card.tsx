"use client";

import { useMemo } from "react";
import { planIntensityOption, planVolumeOption, phaseColor } from "@/components/charts/plan-weeks-option";
import { ChartFrame, useDailyHeight } from "@/components/charts/chart-frame";
import { useChartPalette } from "@/components/charts/echart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { useTouch } from "@/hooks/use-touch";
import { todayLocal } from "@/lib/dates";
import { INTENSITIES, INTENSITY_LABEL } from "@/lib/training/estimate";
import type { PlanSummary } from "@/lib/training/plan-summary";
import { PHASE_LABEL, type Phase } from "@/lib/training/skeleton";

const VIEWS = {
  volume: {
    label: "Volume",
    description:
      "Planned time per week, by phase. The dark bar is what you did, the dashed line is the week's target and the line is how well the sessions went (execution).",
    option: planVolumeOption,
  },
  intensity: {
    label: "Intensity",
    description:
      "Endurance time per week at each intensity: planned (light, left) and done in every activity from heart-rate zones (solid, right). Strength and yoga are left out.",
    option: planIntensityOption,
  },
} as const;
type View = keyof typeof VIEWS;

const PHASES: Phase[] = ["base", "build", "peak", "taper"];

type SwatchKind = "box" | "bar" | "dashed-box" | "line" | "solid-line";

function Swatch({ color, kind = "box" }: { color: string; kind?: SwatchKind }) {
  const style = {
    box: { background: color },
    bar: { background: color },
    "dashed-box": { border: `1.5px dashed ${color}`, background: `${color}66` },
    line: { borderTop: `1.5px dashed ${color}` },
    "solid-line": { borderTop: `2px solid ${color}` },
  }[kind];
  const size = {
    box: "h-2.5 w-3.5 rounded-[2px]",
    bar: "h-2.5 w-1.5 rounded-[1px]",
    "dashed-box": "h-2.5 w-3.5 rounded-[2px]",
    line: "w-4",
    "solid-line": "w-4",
  }[kind];
  return <span aria-hidden className={`inline-block ${size}`} style={style} />;
}

function LegendItem({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      {swatch}
      {children}
    </li>
  );
}

// The plan week by week: how big each week is and what phase it belongs to, or how hard it is.
export function PlanWeeksCard({ summary, raceName }: { summary: PlanSummary; raceName?: string }) {
  const palette = useChartPalette();
  const touch = useTouch();
  const frameHeight = useDailyHeight(320);
  const [stored, setView] = useLocalStorage<string>("plan.overviewView", "volume");
  const view: View = stored === "intensity" ? "intensity" : "volume";
  const today = todayLocal();
  const option = useMemo(
    () => VIEWS[view].option({ summary, palette, today, raceName, touch }),
    [view, summary, palette, today, raceName, touch],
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
          <p className="text-sm text-muted-foreground">No sessions are planned yet. Add workouts in the Week tab.</p>
        ) : (
          <>
            <ChartFrame option={option} height={frameHeight} zoom={false} fullscreen={false} />
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {view === "volume" ? (
                <>
                  {phases.map((p) => (
                    <LegendItem key={p} swatch={<Swatch color={phaseColor(p, palette)} />}>
                      {PHASE_LABEL[p]}
                    </LegendItem>
                  ))}
                  {!phases.length && (
                    <LegendItem swatch={<Swatch color={phaseColor(null, palette)} />}>Planned</LegendItem>
                  )}
                  <LegendItem swatch={<Swatch color={palette.text} kind="bar" />}>Done</LegendItem>
                  {weeks.some((w) => w.targetS !== null) && (
                    <LegendItem swatch={<Swatch color={palette.text} kind="line" />}>Target</LegendItem>
                  )}
                  {weeks.some((w) => w.execution !== null) && (
                    <LegendItem swatch={<Swatch color={palette.training.execution} kind="solid-line" />}>
                      Execution %
                    </LegendItem>
                  )}
                  {weeks.some((w) => w.cutback) && (
                    <LegendItem swatch={<Swatch color={palette.textSecondary} kind="dashed-box" />}>
                      Easier week
                    </LegendItem>
                  )}
                </>
              ) : (
                <>
                  {INTENSITIES.map((k) => (
                    <LegendItem key={k} swatch={<Swatch color={palette.intensity[k]} />}>
                      {INTENSITY_LABEL[k]}
                    </LegendItem>
                  ))}
                  <LegendItem swatch={<Swatch color={palette.textSecondary} kind="dashed-box" />}>Planned</LegendItem>
                  <LegendItem swatch={<Swatch color={palette.text} kind="bar" />}>Done</LegendItem>
                </>
              )}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
