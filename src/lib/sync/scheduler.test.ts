import { describe, expect, it } from "vitest";
import { schedulerState } from "./scheduler";

describe("schedulerState", () => {
  it("is disabled with reason no-key without a Garmin key", () => {
    expect(schedulerState({ garminApiKey: undefined, syncIntervalMinutes: 30 })).toEqual({
      enabled: false,
      reason: "no-key",
    });
  });

  it("is disabled with reason interval-off when the interval is 0", () => {
    expect(schedulerState({ garminApiKey: "key", syncIntervalMinutes: 0 })).toEqual({
      enabled: false,
      reason: "interval-off",
    });
  });

  it("is enabled with a key and an interval above 0", () => {
    expect(schedulerState({ garminApiKey: "key", syncIntervalMinutes: 30 })).toEqual({ enabled: true });
  });
});
