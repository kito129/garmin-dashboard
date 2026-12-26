import { describe, expect, it } from "vitest";
import type { CompareItem } from "@/lib/contract/activities";
import type { Streams } from "@/lib/fit/parse";
import type { Panel } from "@/components/charts/stream-panels";
import { comparePanels, panelReadout } from "./compare-panels";
import { metricsFor } from "./stream-metrics";

const COUNT = 20;
const steady = (value: number) => Array.from({ length: COUNT }, () => value);

function streams(withHr = true): Streams {
  return {
    t: Array.from({ length: COUNT }, (_, i) => i),
    dist: Array.from({ length: COUNT }, (_, i) => i * 3),
    speed: steady(3.3),
    ...(withHr ? { hr: steady(150) } : {}),
  };
}

function item(id: number, overrides: Partial<CompareItem> = {}): CompareItem {
  return { id, name: `Run ${id}`, sport: "running", streams: streams(), ...overrides } as CompareItem;
}

const colors = ["color-a", "color-b", "color-c"];

describe("comparePanels", () => {
  it("draws one series per activity and only the visible metrics", () => {
    const panels = comparePanels([item(1), item(2)], colors, "running", "distance", ["hr"]);
    expect(panels).toHaveLength(1);
    expect(panels[0].series).toHaveLength(2);
  });

  it("keeps every recorded metric when no list is given", () => {
    const panels = comparePanels([item(1), item(2)], colors, "running", "distance");
    expect(panels.map((p) => p.metric.key)).toEqual(["pace", "hr"]);
  });

  it("follows the order of the visible list and skips a metric no activity recorded", () => {
    const items = [item(1), item(2)];
    const keys = (visible: Parameters<typeof comparePanels>[4]) =>
      comparePanels(items, colors, "running", "distance", visible).map((p) => p.metric.key);
    expect(keys(["hr", "pace"])).toEqual(["hr", "pace"]);
    expect(keys(["pace", "hr"])).toEqual(["pace", "hr"]);
    expect(keys(["hr", "power", "pace"])).toEqual(["hr", "pace"]);
  });

  it("gives a metric only one activity recorded a single series", () => {
    const items = [item(1), item(2, { streams: streams(false) })];
    const hr = comparePanels(items, colors, "running", "distance").find((p) => p.metric.key === "hr");
    expect(hr?.series).toHaveLength(1);
    expect(hr?.series[0].name).toBe("Run 1");
  });

  it("skips an activity without streams", () => {
    const panels = comparePanels([item(1), item(2, { streams: null })], colors, "running", "distance", ["hr"]);
    expect(panels[0].series).toHaveLength(1);
    expect(
      comparePanels([item(1, { streams: null }), item(2, { streams: null })], colors, "running", "distance"),
    ).toEqual([]);
  });

  it("colors each series by the activity's place in the list", () => {
    const panels = comparePanels([item(1, { streams: null }), item(2)], colors, "running", "distance", ["hr"]);
    expect(panels[0].series.map((s) => s.color)).toEqual([colors[1]]);
  });
});

describe("panelReadout", () => {
  const hr = (series: { name: string; color: string; xs: number[]; values: (number | null)[] }[]): Panel => ({
    metric: metricsFor("running").find((m) => m.key === "hr")!,
    series,
  });

  it("gives each series' value at the last sample at or before x, in series order with its name and color", () => {
    const panel = hr([
      { name: "A", color: "color-a", xs: [0, 10, 20], values: [100, 110, 120] },
      { name: "B", color: "color-b", xs: [0, 5, 10, 15], values: [90, 95, 130, 135] },
    ]);
    expect(panelReadout(panel, 12)).toEqual([
      { name: "A", color: "color-a", value: 110 },
      { name: "B", color: "color-b", value: 130 },
    ]);
  });

  it("gives null for a series that ends before x", () => {
    const panel = hr([
      { name: "A", color: "color-a", xs: [0, 10, 20], values: [100, 110, 120] },
      { name: "B", color: "color-b", xs: [0, 5], values: [90, 95] },
    ]);
    expect(panelReadout(panel, 12).map((r) => r.value)).toEqual([110, null]);
  });

  it("gives null for a series that starts after x", () => {
    const panel = hr([
      { name: "A", color: "color-a", xs: [0, 10, 20], values: [100, 110, 120] },
      { name: "B", color: "color-b", xs: [5, 15], values: [90, 95] },
    ]);
    expect(panelReadout(panel, 2).map((r) => r.value)).toEqual([100, null]);
  });

  it("gives null for a null sample and for a series without samples", () => {
    const panel = hr([
      { name: "A", color: "color-a", xs: [0, 10], values: [100, null] },
      { name: "B", color: "color-b", xs: [], values: [] },
    ]);
    expect(panelReadout(panel, 10).map((r) => r.value)).toEqual([null, null]);
  });

  it("keeps pace as a pace, not as the speed it is plotted at", () => {
    const pace = comparePanels([item(1)], colors, "running", "distance").find((p) => p.metric.key === "pace")!;
    expect(panelReadout(pace, 0.04)[0].value).toBeCloseTo(1000 / 3.3);
  });
});
