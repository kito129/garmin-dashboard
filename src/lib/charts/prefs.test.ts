import { describe, expect, it } from "vitest";
import { prefsFromSetting, resolvePrefs, type SportChartPrefs } from "./prefs";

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
