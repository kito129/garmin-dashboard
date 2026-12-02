import { describe, expect, it } from "vitest";
import type { TrainingActivity } from "../contract/training";
import { vdotAt, vdotHistory } from "./vdot-history";

let nextId = 1;
function act(date: string, extra: Partial<TrainingActivity> = {}): TrainingActivity {
  return {
    id: nextId++,
    name: null,
    typeKey: "running",
    sport: "running",
    eventType: null,
    startLocal: `${date} 08:00:00`,
    distanceM: 5000,
    durationS: 1500,
    movingS: 1500,
    elevGainM: 0,
    avgSpeedMps: 3.33,
    gapMps: null,
    trainingLoad: 100,
    ...extra,
  } as TrainingActivity;
}

// A 5k race in the second week.
const race = act("2026-01-14", { eventType: "race" });

describe("vdotAt", () => {
  it("uses only activities up to the date", () => {
    expect(vdotAt([race], "2026-01-13")).toBeNull();
    expect(vdotAt([race], "2026-01-14")).toBeGreaterThan(30);
  });
});

describe("vdotHistory", () => {
  it("is null before the first effort and a value from that week on", () => {
    const h = vdotHistory([race], "2026-01-05", "2026-01-25");
    expect(h.weeks).toEqual(["2026-01-05", "2026-01-12", "2026-01-19"]);
    expect(h.vdot[0]).toBeNull();
    expect(h.vdot[1]).toBeGreaterThan(30);
    expect(h.vdot[2]).toBeGreaterThan(30);
  });

  it("caps the last week's end at `to`", () => {
    const h = vdotHistory([race], "2026-01-05", "2026-01-13");
    expect(h.vdot).toEqual([null, null]);
  });
});
