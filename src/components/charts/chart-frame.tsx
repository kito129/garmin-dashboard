"use client";

import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { type ComponentProps, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { MOBILE_BREAKPOINT } from "@/hooks/use-mobile";
import { chartHeight, type HeightPreset } from "./chart-height";
import { FULL_WINDOW, zoomWindow, type ZoomWindow } from "./chart-zoom";
import { EChart, type EChartsInstance, type EChartsOption } from "./echart";

type Events = NonNullable<ComponentProps<typeof EChart>["onEvents"]>;

function subscribeToResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/**
 * Height of one chart panel for the current screen width. The snapshot is the number, so a resize re-renders only
 * when it changes.
 */
export function usePanelHeight(preset: HeightPreset = "normal"): number {
  return useSyncExternalStore(
    subscribeToResize,
    () => chartHeight("panel", window.innerWidth, preset),
    // The server cannot know the viewport, so it renders the desktop height and a phone corrects it after hydration.
    () => chartHeight("panel", MOBILE_BREAKPOINT, preset),
  );
}

type FrameProps = {
  option: EChartsOption;
  height: number;
  // Zoom in, out and reset buttons. They never show on the compact preset.
  zoom?: boolean;
  preset?: HeightPreset;
  // A new key drops the zoom window, e.g. when the x axis changes meaning.
  resetKey?: string | number;
  onEvents?: Events;
  onReady?: (chart: EChartsInstance) => void;
};

export function ChartFrame({ resetKey, ...props }: FrameProps) {
  return <Frame key={resetKey} {...props} />;
}

function Frame({ option, height, zoom = true, preset = "normal", onEvents, onReady }: Omit<FrameProps, "resetKey">) {
  const instance = useRef<EChartsInstance | null>(null);
  // In a ref, not state: a wheel zoom changes it often and nothing needs to re-render for it.
  const zoomed = useRef<ZoomWindow>(FULL_WINDOW);

  const events = useMemo<Events>(
    () => ({
      ...onEvents,
      datazoom: (params, chart) => {
        // Read the window from the option: the slider and the wheel report it differently.
        const dz = (chart.getOption() as { dataZoom?: { start?: number; end?: number }[] }).dataZoom?.[0];
        zoomed.current = { start: dz?.start ?? 0, end: dz?.end ?? 100 };
        onEvents?.datazoom?.(params, chart);
      },
    }),
    [onEvents],
  );

  const apply = ({ start, end }: ZoomWindow) => instance.current?.dispatchAction({ type: "dataZoom", start, end });

  // EChart sets every new option with notMerge, which puts the zoom back to the full range.
  // Put the stored window back; the action fires datazoom, so the page's range listener follows.
  useLayoutEffect(() => {
    const { start, end } = zoomed.current;
    if (start > FULL_WINDOW.start || end < FULL_WINDOW.end) {
      instance.current?.dispatchAction({ type: "dataZoom", start, end });
    }
  }, [option]);

  return (
    <div className="relative">
      {zoom && preset !== "compact" && (
        <div className="absolute top-1 right-1 z-10 flex gap-1">
          <Button
            variant="outline"
            size="icon-xs"
            aria-label="Zoom in"
            onClick={() => apply(zoomWindow(zoomed.current, "in"))}
          >
            <ZoomIn />
          </Button>
          <Button
            variant="outline"
            size="icon-xs"
            aria-label="Zoom out"
            onClick={() => apply(zoomWindow(zoomed.current, "out"))}
          >
            <ZoomOut />
          </Button>
          <Button variant="outline" size="icon-xs" aria-label="Reset zoom" onClick={() => apply(FULL_WINDOW)}>
            <RotateCcw />
          </Button>
        </div>
      )}
      <EChart
        option={option}
        height={height}
        onEvents={events}
        onReady={(chart) => {
          instance.current = chart;
          onReady?.(chart);
        }}
      />
    </div>
  );
}
