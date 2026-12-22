import { describe, expect, it } from "vitest";
import type { MetricKey } from "@/lib/metrics/stream-metrics";
import {
  defaultOverlay,
  metricRows,
  moveMetric,
  prefsFromSetting,
  prefsToSave,
  resolvePrefs,
  toggleMetric,
  toggleOverlay,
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

describe("toggleOverlay", () => {
  it("adds a metric at the end, up to three", () => {
    expect(toggleOverlay(["hr", "pace"], "power")).toEqual(["hr", "pace", "power"]);
    expect(toggleOverlay(["hr", "pace", "power"], "cadence")).toEqual(["hr", "pace", "power"]);
  });

  it("removes a metric, but keeps the last one", () => {
    expect(toggleOverlay(["hr", "pace"], "hr")).toEqual(["pace"]);
    expect(toggleOverlay(["hr"], "hr")).toEqual(["hr"]);
  });

  it("does not change the list it was given", () => {
    const overlay: MetricKey[] = ["hr", "pace"];
    toggleOverlay(overlay, "hr");
    toggleOverlay(overlay, "power");
    expect(overlay).toEqual(["hr", "pace"]);
  });
});

describe("defaultOverlay", () => {
  it("takes the first three visible metrics, or fewer when fewer are visible", () => {
    expect(defaultOverlay(["pace", "hr", "power", "cadence"])).toEqual(["pace", "hr", "power"]);
    expect(defaultOverlay(["pace", "hr"])).toEqual(["pace", "hr"]);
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
  const savedOverlay: SportChartPrefs = {
    view: "overlay",
    visible: ["hr", "power"],
    overlay: ["hr", "power"],
    height: "tall",
  };

  it("returns a copy of the saved visible list when the patch has no visible", () => {
    const result = prefsToSave(savedOverlay, { height: "normal" }, ["hr", "power"], standard);
    expect(result.visible).toEqual(savedOverlay.visible);
    expect(result.visible).not.toBe(savedOverlay.visible);
  });

  it("keeps a saved metric this activity did not record where it was", () => {
    const saved = prefs(["hr", "power", "pace"]);
    const result = prefsToSave(saved, { visible: ["pace", "hr"] }, ["hr", "pace"], standard);
    expect(result.visible).toEqual(["pace", "power", "hr"]);
  });

  it("starts from the standard list when nothing is saved, so a metric this activity did not record stays visible", () => {
    const result = prefsToSave(undefined, { visible: ["hr"] }, ["pace", "hr"], standard);
    expect(result.visible).toEqual(["hr", "power", "alt"]); // pace was hidden here, power and alt were not recorded
  });

  it("appends a newly ticked metric that was not in the saved list", () => {
    const saved = prefs(["hr", "power"]);
    const result = prefsToSave(saved, { visible: ["hr", "pace"] }, ["pace", "hr"], standard);
    expect(result.visible).toEqual(["hr", "power", "pace"]);
  });

  it("leaves the view, overlay and height as saved when only the visible list changes", () => {
    const result = prefsToSave(savedOverlay, { visible: ["hr"] }, ["hr"], standard);
    expect(result).toEqual({ view: "overlay", visible: ["hr", "power"], overlay: ["hr", "power"], height: "tall" });
    expect(prefsToSave(undefined, { visible: ["hr"] }, ["pace", "hr"], standard)).toMatchObject({
      view: "stacked",
      overlay: [],
      height: "normal",
    });
  });

  it("replaces the saved overlay and leaves the rest as saved", () => {
    const result = prefsToSave(savedOverlay, { overlay: ["pace"] }, ["pace", "hr", "power"], standard);
    expect(result).toEqual({ view: "overlay", visible: ["hr", "power"], overlay: ["pace"], height: "tall" });
  });

  it("starts an overlay patch from the standard list and the defaults when nothing is saved", () => {
    expect(prefsToSave(undefined, { overlay: ["hr"] }, ["hr"], standard)).toEqual({
      view: "stacked",
      visible: standard,
      overlay: ["hr"],
      height: "normal",
    });
  });

  it("changes only the view for a view patch, and only the height for a height patch", () => {
    expect(prefsToSave(savedOverlay, { view: "stacked" }, ["hr"], standard)).toEqual({
      ...savedOverlay,
      view: "stacked",
    });
    expect(prefsToSave(savedOverlay, { height: "normal" }, ["hr"], standard)).toEqual({
      ...savedOverlay,
      height: "normal",
    });
  });
});
