import { describe, expect, it } from "vitest";
import { isSettingKey, parseSetting } from "./settings-schema";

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
});
