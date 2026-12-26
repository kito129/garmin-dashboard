"use client";

import { Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "@/components/ui/button";
import { MOBILE_BREAKPOINT } from "@/hooks/use-mobile";
import { useTouch } from "@/hooks/use-touch";
import { chartHeight, dailyHeight, type HeightPreset } from "./chart-height";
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

/** Height of a daily or intraday chart: `base` on a desktop, a step less on a phone. */
export function useDailyHeight(base: number): number {
  return useSyncExternalStore(
    subscribeToResize,
    () => dailyHeight(base, window.innerWidth),
    () => dailyHeight(base, MOBILE_BREAKPOINT),
  );
}

/** Height that depends on the screen width alone, like the profile chart of an activity. */
export function useResponsiveHeight(heightFor: (width: number) => number): number {
  return useSyncExternalStore(
    subscribeToResize,
    () => heightFor(window.innerWidth),
    () => heightFor(MOBILE_BREAKPOINT),
  );
}

type FrameProps = {
  option: EChartsOption;
  height: number;
  // Zoom in, out and reset buttons. They never show on the compact preset. A touch screen has the pinch, so it keeps
  // only the reset.
  zoom?: boolean;
  // A button that fills the viewport with the chart. Never on the compact preset either.
  fullscreen?: boolean;
  preset?: HeightPreset;
  // A new key drops the zoom window, e.g. when the x axis changes meaning.
  resetKey?: string | number;
  // The window to open at, for a chart that mounts while a connected chart is already zoomed.
  initialZoom?: ZoomWindow;
  // A control rendered first in the toolbar, e.g. the metrics menu. It also shows on the compact preset.
  menu?: ReactNode;
  onEvents?: Events;
  onReady?: (chart: EChartsInstance) => void;
};

export function ChartFrame({ resetKey, ...props }: FrameProps) {
  return <Frame key={resetKey} {...props} />;
}

function Frame({
  option,
  height,
  zoom = true,
  fullscreen = true,
  preset = "normal",
  menu,
  initialZoom,
  onEvents,
  onReady,
}: Omit<FrameProps, "resetKey">) {
  const touch = useTouch();
  const root = useRef<HTMLDivElement>(null);
  const instance = useRef<EChartsInstance | null>(null);
  const [full, setFull] = useState(false);
  const pushed = useRef(false);
  // In a ref, not state: a wheel zoom changes it often and nothing needs to re-render for it.
  const zoomed = useRef<ZoomWindow>(initialZoom ?? FULL_WINDOW);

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

  // A chart that mounts beside an already zoomed one opens at its window. The first option is applied lazily, on the
  // next frame, so a dispatch in the same tick would be overwritten: wait one frame.
  useEffect(() => {
    if (!initialZoom) return;
    const frame = requestAnimationFrame(() => {
      const chart = instance.current;
      if (chart && !chart.isDisposed()) chart.dispatchAction({ type: "dataZoom", ...initialZoom });
    });
    return () => cancelAnimationFrame(frame);
    // Only at mount: after that the connected charts keep each other in step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A tap outside the frame takes the tooltip away, like a mouse-out does. On touch the tooltip is pinned until then.
  // The leave also tells the page's updateAxisPointer listener, which clears its readout.
  useEffect(() => {
    if (!touch) return;
    const dismiss = (event: PointerEvent) => {
      const chart = instance.current;
      if (!chart || chart.isDisposed() || root.current?.contains(event.target as Node)) return;
      // ECharts ignores hideTip while the tooltip is pinned: drop the pin for the hide, then pin it again for the next touch.
      const tooltip = (chart.getOption() as { tooltip?: { alwaysShowContent?: boolean }[] }).tooltip?.[0];
      const pinned = tooltip?.alwaysShowContent === true;
      if (pinned) chart.setOption({ tooltip: { alwaysShowContent: false } });
      chart.dispatchAction({ type: "hideTip" });
      chart.dispatchAction({ type: "updateAxisPointer", currTrigger: "leave" });
      if (pinned) chart.setOption({ tooltip: { alwaysShowContent: true } });
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [touch]);

  // Full screen is a CSS state on the same elements, not the Fullscreen API (an iPhone has none for a chart) and not a
  // portal (that would mount a new chart and lose the zoom). Entering adds a history entry so Back leaves it.
  const enterFull = () => {
    window.history.pushState(window.history.state, "");
    pushed.current = true;
    setFull(true);
  };
  const exitFull = () => {
    // Going back removes the entry we added; its popstate does the state change.
    if (pushed.current) window.history.back();
    else setFull(false);
  };

  useEffect(() => {
    if (!full) return;
    const onPop = () => {
      pushed.current = false;
      setFull(false);
    };
    // An open popover handles Escape first and marks the event: that press only closes the popover.
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !event.defaultPrevented && exitFull();
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
  }, [full]);

  // The zoom and full screen buttons are never on the compact preset; a menu is.
  const buttons = preset !== "compact" && (zoom || fullscreen);
  const toolbar = buttons || menu != null;
  const pan = zoom ? "touch-pan-y" : "";

  return (
    // pan-y: a vertical swipe scrolls the page, a horizontal drag or a pinch goes to the chart. Without a dataZoom
    // there is nothing to pinch, so the page keeps its own pinch and pan.
    <div ref={root} className={full ? `fixed inset-0 z-50 bg-background ${pan}` : `relative ${pan}`}>
      {toolbar && (
        <div className="absolute top-1 right-1 z-10 flex gap-1">
          {menu}
          {buttons && zoom && (
            <>
              {!touch && (
                <>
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
                </>
              )}
              <Button variant="outline" size="icon-xs" aria-label="Reset zoom" onClick={() => apply(FULL_WINDOW)}>
                <RotateCcw />
              </Button>
            </>
          )}
          {buttons && fullscreen && (
            <Button
              variant="outline"
              size="icon-xs"
              aria-label={full ? "Exit full screen" : "Full screen"}
              onClick={full ? exitFull : enterFull}
            >
              {full ? <Minimize2 /> : <Maximize2 />}
            </Button>
          )}
        </div>
      )}
      <div className={full ? "h-full overflow-y-auto overscroll-contain p-3 pt-10" : undefined}>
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
    </div>
  );
}
