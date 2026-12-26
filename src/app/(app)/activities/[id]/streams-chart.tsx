"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChartFrame, usePanelHeight } from "@/components/charts/chart-frame";
import { linkZoom } from "@/components/charts/chart-link";
import { type EChartsInstance, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { LapStrip } from "@/components/charts/lap-strip";
import { MetricsMenu } from "@/components/charts/metrics-menu";
import { OVERLAY_TOP, overlayOption, overlayPlotHeight } from "@/components/charts/overlay-option";
import { orderPanels, type Panel, stackedOption, ZOOM_BAND } from "@/components/charts/stream-panels";
import { zonePieces } from "@/components/charts/zone-pieces";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useChartPrefs } from "@/hooks/use-chart-prefs";
import { useTouch } from "@/hooks/use-touch";
import { defaultOverlay } from "@/lib/charts/prefs";
import type { Streams } from "@/lib/fit/parse";
import { formatXFor, recordedMetrics, xAxisFor, type XMode } from "@/lib/metrics/stream-metrics";
import { currentLap, lapBars, lapRanges, lapWindow } from "@/lib/metrics/lap-ranges";
import { nearestIndex } from "@/lib/metrics/series";
import type { Sport } from "@/lib/metrics/sport";
import type { Zone } from "@/lib/metrics/zones";
import { readoutAt } from "@/lib/metrics/stream-readout";
import { rangeCells, rangeStats } from "@/lib/metrics/range-stats";
import { formatDistance } from "@/lib/metrics/units";
import { RangeStatsRow } from "./range-stats-row";

export function StreamsChart({
  streams,
  sport,
  mode,
  hrZones,
  onHover,
  cursor,
  onRange,
  range,
  laps,
}: {
  streams: Streams;
  sport: Sport;
  mode: XMode;
  // The heart rate zones of the session: the heart rate line is colored by zone. Leave them out for a single color.
  hrZones?: Zone[] | null;
  onHover?: (index: number | null) => void;
  // A sample to put the cursor on from outside (the route map); null takes it away.
  cursor?: number | null;
  // The samples inside the zoom window, null when the whole activity is in view.
  onRange?: (range: [number, number] | null) => void;
  // The same window, held by the parent: the stats row under the readout shows it. Null shows no row.
  range?: [number, number] | null;
  // The FIT laps: with two or more, a lap selector and a strip of lap bars sit above the chart.
  laps?: Record<string, unknown>[];
}) {
  const palette = useChartPalette();
  const touch = useTouch();
  // Sample under the cursor, kept here (not only forwarded to the map) so the readout works
  // for activities without GPS too.
  const [hover, setHover] = useState<{ xs: number[]; index: number } | null>(null);
  const xs = useMemo(() => xAxisFor(streams, sport, mode), [streams, sport, mode]);
  const formatX = useMemo(() => formatXFor(mode), [mode]);
  const chart = useRef<EChartsInstance | null>(null);
  const hrPieces = useMemo(() => zonePieces(hrZones, palette), [hrZones, palette]);

  const panels = useMemo<Panel[]>(
    () =>
      recordedMetrics(streams, sport).map(({ metric, values }) => ({
        metric,
        series: [{ name: metric.label, color: metric.color(palette), xs, values }],
      })),
    [streams, sport, palette, xs],
  );

  const recorded = useMemo(() => panels.map((panel) => panel.metric.key), [panels]);
  const { prefs, isPending, save } = useChartPrefs(sport, recorded);
  // A saved list can be empty. The chart, the readout and the menu then all use every recorded metric, so none of them
  // goes empty and the menu's toggle and move rules count the metrics on screen.
  const visible = prefs.visible.length ? prefs.visible : recorded;
  // The same fallback for the overlay: the first three visible metrics. The saved list stays as saved.
  // Memoized: a fresh array on every render (each hover sets state) would rebuild the chart option every time.
  const overlay = useMemo(
    () => (prefs.overlay.length ? prefs.overlay : defaultOverlay(visible)),
    [prefs.overlay, visible],
  );
  const overlayView = prefs.view === "overlay";
  const panelHeight = usePanelHeight(prefs.height);
  // The overlay chart is as tall as two stacked panels, so it reads as one big panel rather than a small one.
  const plotHeight = overlayPlotHeight(panelHeight);
  // The placeholder while the saved choices load has the height of the default chart.
  const normalPanelHeight = usePanelHeight("normal");

  const option = useMemo<EChartsOption>(() => {
    // The values sit in the readout under the chart; the tooltip only says where the cursor is.
    const tooltip = (params: unknown) => {
      const index = (params as { dataIndex: number }[])[0]?.dataIndex;
      return index === undefined ? "" : `<span style="color:${palette.muted}">${formatX(xs[index])}</span>`;
    };
    return overlayView
      ? overlayOption({ panels, overlay, palette, formatX, tooltip, plotHeight, touch, hrPieces })
      : stackedOption({ panels, visible, palette, formatX, panelHeight, touch, tooltip, paceAsSpeed: true, hrPieces });
  }, [panels, visible, overlay, overlayView, palette, formatX, xs, panelHeight, plotHeight, touch, hrPieces]);

  const onEvents = useMemo(() => {
    const report = (index: number | null) => {
      setHover(index === null ? null : { xs, index });
      onHover?.(index);
    };
    return {
      updateAxisPointer: (event: unknown) => {
        const value = (event as { axesInfo?: { axisDim: string; value: number }[] }).axesInfo?.find(
          (a) => a.axisDim === "x",
        )?.value;
        report(value === undefined ? null : nearestIndex(xs, value));
      },
      // Lifting a finger ends the touch like a mouse-out. The tooltip stays, so the readout stays with it, until a tap
      // outside the chart makes the frame send a leave.
      globalout: () => {
        if (!touch) report(null);
      },
      datazoom: (_event: unknown, instance: EChartsInstance) => {
        if (!onRange) return;
        // Read the window from the option: the slider and the wheel report it differently.
        const zoom = (instance.getOption() as { dataZoom?: { start?: number; end?: number }[] }).dataZoom?.[0];
        const [start, end] = [zoom?.start ?? 0, zoom?.end ?? 100];
        if (start <= 0 && end >= 100) return onRange(null);
        const xMax = xs.at(-1) ?? 0;
        onRange([nearestIndex(xs, (xMax * start) / 100), nearestIndex(xs, (xMax * end) / 100)]);
      },
    };
  }, [onHover, onRange, xs, touch]);

  // The route map moves the cursor: show the tooltip at that x, in the middle of the first panel or of the overlay
  // plot (which starts lower, below the axis names). Its updateAxisPointer then reports the sample like a mouse
  // would, updating the readout too.
  useEffect(() => {
    const instance = chart.current;
    // The chart is rebuilt on an x-axis change, so the ref can hold a disposed instance until the new one is ready.
    if (!instance || instance.isDisposed() || cursor === undefined) return;
    if (cursor === null || xs[cursor] === undefined) {
      instance.dispatchAction({ type: "hideTip" });
      instance.dispatchAction({ type: "updateAxisPointer", currTrigger: "leave" });
      return;
    }
    const x = instance.convertToPixel({ xAxisIndex: 0 }, xs[cursor]);
    instance.dispatchAction({
      type: "showTip",
      x,
      y: overlayView ? OVERLAY_TOP + plotHeight / 2 : 24 + panelHeight / 2,
    });
  }, [cursor, xs, panelHeight, plotHeight, overlayView]);

  const [rangeStart, rangeEnd] = range ?? [];
  const stats = useMemo(
    () =>
      rangeStart === undefined || rangeEnd === undefined ? null : rangeStats(streams, sport, rangeStart, rangeEnd),
    [streams, sport, rangeStart, rangeEnd],
  );

  // Pool swims show their laps as bars in the laps table, and have no route stream to select a stretch of.
  const lapList = useMemo(
    () => (sport === "swimming" ? [] : (laps ?? []).filter((lap) => Number.isFinite(lap.startTime))),
    [laps, sport],
  );
  // `lapRanges` keeps the laps that have a start time, so `lapList` lines up with `ranges` one to one.
  const ranges = useMemo(() => lapRanges(lapList, streams), [lapList, streams]);
  const bars = useMemo(() => lapBars(ranges, xs), [ranges, xs]);
  const labels = useMemo(
    () =>
      lapList.map((lap, i) => {
        const dist = typeof lap.totalDistance === "number" && lap.totalDistance > 0 ? lap.totalDistance : null;
        return dist === null ? `Lap ${i + 1}` : `Lap ${i + 1}, ${formatDistance(dist)}`;
      }),
    [lapList],
  );
  const selectedLap = currentLap(range ?? null, ranges, xs);
  const zoomTo = (window: { start: number; end: number }) => {
    if (chart.current && !chart.current.isDisposed()) chart.current.dispatchAction({ type: "dataZoom", ...window });
  };
  const selectLap = (i: number) => zoomTo(lapWindow(ranges[i], xs));

  const shown = orderPanels(panels, overlayView ? overlay : visible);
  const cells = readoutAt(
    shown.map(({ metric, series: [s] }) => ({
      key: metric.key,
      label: metric.label,
      color: s.color,
      format: metric.format,
      values: s.values,
    })),
    // A switch of x axis remounts the chart without a mouse-out; its old index no longer applies.
    hover?.xs === xs ? hover.index : null,
  );

  if (!panels.length)
    return <p className="text-sm text-muted-foreground">No time series recorded for this activity.</p>;
  if (isPending) return <Skeleton style={{ height: panels.length * normalPanelHeight + ZOOM_BAND }} />;

  // The stats cells of the metrics on screen, each with the color of its line. Elevation has no stats cell.
  const statCells = range
    ? rangeCells(
        stats,
        shown.filter(({ metric }) => metric.key !== "alt"),
      ).map((cell) => ({ ...cell, color: shown.find(({ metric }) => metric.key === cell.key)?.series[0].color }))
    : [];

  return (
    <>
      {ranges.length > 1 && (
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={!range ? "whole" : selectedLap === null ? "custom" : String(selectedLap)}
            onValueChange={(value) => {
              if (value === "whole") zoomTo({ start: 0, end: 100 });
              else if (value !== "custom") selectLap(Number(value));
            }}
          >
            <SelectTrigger className="w-full sm:w-48" aria-label="Lap">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="whole">Whole workout</SelectItem>
              {ranges.map((_, i) => (
                <SelectItem key={i} value={String(i)}>
                  {labels[i].replace(", ", " · ")}
                </SelectItem>
              ))}
              {range && selectedLap === null && (
                <SelectItem value="custom" disabled>
                  Custom range
                </SelectItem>
              )}
            </SelectContent>
          </Select>
          <div className="min-w-0 flex-1">
            <LapStrip bars={bars} labels={labels} selected={selectedLap} onSelect={selectLap} />
          </div>
        </div>
      )}
      <dl className="mb-2 grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-x-4 gap-y-2 border-b pb-3">
        {cells.map((cell) => (
          <div key={cell.key}>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="inline-block h-0.5 w-3" style={{ background: cell.color }} aria-hidden />
              {cell.label}
            </dt>
            <dd className="text-sm font-semibold tabular-nums">{cell.value ?? "–"}</dd>
          </div>
        ))}
      </dl>
      <ChartFrame
        option={option}
        height={(overlayView ? 2 : visible.length) * panelHeight + ZOOM_BAND}
        preset={prefs.height}
        menu={
          <MetricsMenu
            metrics={panels.map(({ metric }) => ({ key: metric.key, label: metric.label }))}
            prefs={{ ...prefs, visible, overlay }}
            onChange={save}
          />
        }
        resetKey={mode}
        onEvents={onEvents}
        onReady={(instance) => {
          chart.current = instance;
          // On the distance axis the profile chart under the data follows this zoom; on time it has nothing to follow.
          linkZoom(instance, mode === "distance");
        }}
      />
      {range && (
        <RangeStatsRow
          cells={statCells}
          from={formatX(xs[range[0]])}
          to={formatX(xs[range[1]])}
          // Below the chart, so it appearing during a drag moves nothing under the pointer. Zooming out to the
          // whole activity makes the datazoom handler report no range, which removes the row.
          onClear={() => chart.current?.dispatchAction({ type: "dataZoom", start: 0, end: 100 })}
        />
      )}
    </>
  );
}
