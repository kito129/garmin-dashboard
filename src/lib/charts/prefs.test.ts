import { describe, expect, it } from "vitest";
import type { MetricKey } from "@/lib/metrics/stream-metrics";
import {
  metricRows,
  moveMetric,
  prefsFromSetting,
  prefsToSave,
  resolvePrefs,
  toggleMetric,
  type SportChartPrefs,
} from "./prefs";

const recorded = ["pace", "hr", "power"] as const;

describe("resolvePrefs", () => {
  it("falls back to the stacked view, every recorded metric in the standard order and the normal height", () => {
    expect(resolvePrefs(undefined, [...recorded])).toEqual({
      view: "stacked",
      visible: ["pace", "hr", "power"],
      overlay: [],
      height: "normal",
    });
  });

  it("skips a saved metric the activity did not record, and keeps a recorded one that is not listed hidden", () => {
    const saved: SportChartPrefs = { view: "stacked", visible: ["hr", "cadence", "pace"], overlay: [], height: "tall" };
    const resolved = resolvePrefs(saved, [...recorded]);
    expect(resolved.visible).toEqual(["hr", "pace"]); // cadence not recorded, power not listed
    expect(resolved.height).toBe("tall");
  });

  it("keeps the order the athlete saved, not the standard one", () => {
    const saved: SportChartPrefs = { view: "stacked", visible: ["power", "pace"], overlay: [], height: "normal" };
    expect(resolvePrefs(saved, [...recorded]).visible).toEqual(["power", "pace"]);
  });

  it("drops overlay metrics the activity did not record", () => {
    const saved: SportChartPrefs = { view: "overlay", visible: ["hr"], overlay: ["hr", "cadence"], height: "normal" };
    expect(resolvePrefs(saved, [...recorded])).toMatchObject({ view: "overlay", overlay: ["hr"] });
  });

  it("keeps an empty saved list as nothing visible, because the athlete chose it", () => {
    const saved: SportChartPrefs = { view: "stacked", visible: [], overlay: [], height: "normal" };
    expect(resolvePrefs(saved, [...recorded]).visible).toEqual([]);
  });
});

describe("prefsFromSetting", () => {
  it("reads a stored value, and treats nothing saved, or a value of an old shape, as no choices", () => {
    const stored = { running: { view: "overlay", visible: ["hr"], overlay: ["hr"], height: "tall" } };
    expect(prefsFromSetting(stored)).toEqual(stored);
    expect(prefsFromSetting(null)).toEqual({});
    expect(prefsFromSetting(undefined)).toEqual({});
    expect(prefsFromSetting({ running: { view: "grid" } })).toEqual({});
    expect(prefsFromSetting("running")).toEqual({});
  });
});

describe("toggleMetric", () => {
  it("hides a visible metric and adds a hidden one at the end", () => {
    expect(toggleMetric(["hr", "pace"], "hr")).toEqual(["pace"]);
    expect(toggleMetric(["hr"], "pace")).toEqual(["hr", "pace"]);
  });

  it("keeps the last visible metric, so the chart never ends up empty", () => {
    expect(toggleMetric(["hr"], "hr")).toEqual(["hr"]);
  });

  it("does not change the list it was given", () => {
    const visible: MetricKey[] = ["hr", "pace"];
    toggleMetric(visible, "hr");
    toggleMetric(visible, "power");
    expect(visible).toEqual(["hr", "pace"]);
  });
});

describe("moveMetric", () => {
  it("swaps a metric with its neighbour", () => {
    expect(moveMetric(["pace", "hr", "power"], "hr", "up")).toEqual(["hr", "pace", "power"]);
    expect(moveMetric(["pace", "hr", "power"], "hr", "down")).toEqual(["pace", "power", "hr"]);
  });

  it("leaves the list as it is at either end, or for a metric that is not in it", () => {
    expect(moveMetric(["pace", "hr"], "pace", "up")).toEqual(["pace", "hr"]);
    expect(moveMetric(["pace", "hr"], "hr", "down")).toEqual(["pace", "hr"]);
    expect(moveMetric(["pace", "hr"], "power", "up")).toEqual(["pace", "hr"]);
  });

  it("does not change the list it was given", () => {
    const visible: MetricKey[] = ["pace", "hr", "power"];
    moveMetric(visible, "hr", "up");
    expect(visible).toEqual(["pace", "hr", "power"]);
  });
});

describe("metricRows", () => {
  it("lists the visible metrics in the saved order, then the hidden recorded ones in the standard order", () => {
    expect(metricRows(["hr", "pace"], ["pace", "hr", "power", "cadence"])).toEqual([
      { key: "hr", visible: true },
      { key: "pace", visible: true },
      { key: "power", visible: false },
      { key: "cadence", visible: false },
    ]);
  });

  it("leaves out a visible metric the activity did not record", () => {
    expect(metricRows(["hr", "cadence"], ["pace", "hr"])).toEqual([
      { key: "hr", visible: true },
      { key: "pace", visible: false },
    ]);
  });
});

describe("prefsToSave", () => {
  const standard: MetricKey[] = ["pace", "hr", "power", "alt"];
  const prefs = (visible: MetricKey[], overlay: MetricKey[] = []): SportChartPrefs => ({
    view: "stacked",
    visible,
    overlay,
    height: "normal",
  });

  it("keeps a saved metric this activity did not record where it was", () => {
    const saved = prefs(["hr", "power", "pace"]);
    const result = prefsToSave(saved, prefs(["pace", "hr"]), ["hr", "pace"], standard);
    expect(result.visible).toEqual(["pace", "power", "hr"]);
  });

  it("starts from the standard list when nothing is saved, so a metric this activity did not record stays visible", () => {
    const result = prefsToSave(undefined, prefs(["hr"]), ["pace", "hr"], standard);
    expect(result.visible).toEqual(["hr", "power", "alt"]); // pace was hidden here, power and alt were not recorded
  });

  it("passes a saved overlay and view through unchanged", () => {
    const saved: SportChartPrefs = {
      view: "overlay",
      visible: ["hr", "power"],
      overlay: ["hr", "power"],
      height: "normal",
    };
    const next: SportChartPrefs = { view: "stacked", visible: ["hr"], overlay: [], height: "tall" };
    const result = prefsToSave(saved, next, ["hr"], standard);
    expect(result.overlay).toEqual(["hr", "power"]);
    expect(result.view).toBe("overlay");
    expect(result.height).toBe("tall");
  });

  it("appends a newly ticked metric that was not in the saved list", () => {
    const saved = prefs(["hr", "power"]);
    const result = prefsToSave(saved, prefs(["hr", "pace"]), ["pace", "hr"], standard);
    expect(result.visible).toEqual(["hr", "power", "pace"]);
  });
});
