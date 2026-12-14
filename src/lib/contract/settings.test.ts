import { describe, expect, it } from "vitest";
import { isSettingKey, parseSetting, SETTING_SCHEMAS } from "./settings";

describe("settings schema", () => {
  it("knows only the declared keys", () => {
    expect(isSettingKey("dashboard.layout")).toBe(true);
    expect(isSettingKey("ai.model")).toBe(true);
    expect(isSettingKey("toString")).toBe(false);
    expect(isSettingKey("garmin.key")).toBe(false);
  });

  it("validates each value against its key", () => {
    expect(parseSetting("ai.model", " gpt-oss:20b ")).toEqual({ ok: true, value: "gpt-oss:20b" });
    expect(parseSetting("ai.model", "").ok).toBe(false);
    expect(parseSetting("ai.allowCloud", true)).toEqual({ ok: true, value: true });
    expect(parseSetting("ai.allowCloud", "yes").ok).toBe(false);
    expect(parseSetting("ai.language", "it")).toEqual({ ok: true, value: "it" });
    expect(parseSetting("ai.language", "fr").ok).toBe(false);
  });

  it("accepts a manual VDOT only in a plausible range", () => {
    expect(parseSetting("training.vdot", { value: 45, setAt: "2026-10-24" }).ok).toBe(true);
    expect(parseSetting("training.vdot", { value: 120, setAt: "2026-10-24" }).ok).toBe(false);
    expect(parseSetting("training.vdot", { value: 45 }).ok).toBe(false);
  });

  it("stores any JSON for the dashboard layout, and null when the value is missing", () => {
    expect(parseSetting("dashboard.layout", [{ i: "hrv" }])).toEqual({ ok: true, value: [{ i: "hrv" }] });
    expect(parseSetting("dashboard.layout", undefined)).toEqual({ ok: true, value: null });
  });

  it("vdot schema without setAt rejects 90", () => {
    const form = SETTING_SCHEMAS["training.vdot"].omit({ setAt: true });
    const r = form.safeParse({ value: 90, note: null });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["value"]);
    expect(form.safeParse({ value: 52.5, note: "  Warsaw half " }).data).toEqual({ value: 52.5, note: "Warsaw half" });
  });

  it("vdot schema gives a readable message for an empty or out-of-range value", () => {
    const form = SETTING_SCHEMAS["training.vdot"].omit({ setAt: true });
    for (const value of [Number.NaN, undefined, 20, 90]) {
      expect(form.safeParse({ value }).error?.issues[0]?.message).toBe("Enter a VDOT between 25 and 85");
    }
  });

  describe("charts.prefs", () => {
    const running = { view: "stacked", visible: ["pace", "hr"], overlay: [], height: "normal" };

    it("charts.prefs rejects an overlay of four metrics", () => {
      const four = {
        running: {
          view: "overlay",
          visible: ["hr", "pace"],
          overlay: ["hr", "pace", "power", "cadence"],
          height: "normal",
        },
      };
      expect(parseSetting("charts.prefs", four).ok).toBe(false);
    });

    it("accepts an overlay of three metrics", () => {
      const three = {
        running: { view: "overlay", visible: ["hr", "pace"], overlay: ["hr", "pace", "power"], height: "normal" },
      };
      expect(parseSetting("charts.prefs", three)).toEqual({ ok: true, value: three });
    });

    it("keeps each sport's choices apart", () => {
      const value = { running, cycling: { ...running, view: "overlay", overlay: ["hr"], height: "tall" } };
      expect(parseSetting("charts.prefs", value)).toEqual({ ok: true, value });
    });

    it("rejects an unknown view, height preset, metric key or sport", () => {
      expect(parseSetting("charts.prefs", { running: { ...running, view: "grid" } }).ok).toBe(false);
      expect(parseSetting("charts.prefs", { running: { ...running, height: "huge" } }).ok).toBe(false);
      expect(parseSetting("charts.prefs", { running: { ...running, visible: ["pace", "vo2"] } }).ok).toBe(false);
      expect(parseSetting("charts.prefs", { running: { ...running, overlay: ["stamina"] } }).ok).toBe(false);
      expect(parseSetting("charts.prefs", { quidditch: running }).ok).toBe(false);
    });

    it("rejects a metric listed twice", () => {
      expect(parseSetting("charts.prefs", { running: { ...running, visible: ["hr", "hr"] } }).ok).toBe(false);
    });
  });
});
