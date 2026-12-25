import { describe, expect, it } from "vitest";
import type { CompareItem } from "@/lib/contract/activities";
import type { Streams } from "@/lib/fit/parse";
import { comparePanels, plottedValue } from "./compare-panels";
import { paceToSpeed } from "./pace-axis";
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

describe("plottedValue", () => {
  it("turns the speed pace is plotted at back into a pace", () => {
    const [pace, hr] = ["pace", "hr"].map((key) => metricsFor("running").find((m) => m.key === key)!);
    expect(plottedValue(pace, paceToSpeed(300))).toBeCloseTo(300);
    expect(plottedValue(hr, 150)).toBe(150);
  });
});
