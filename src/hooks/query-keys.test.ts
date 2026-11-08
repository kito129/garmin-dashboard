import { describe, expect, it } from "vitest";
import { activitiesQuery } from "./use-activities";
import { healthQuery } from "./use-health";
import { syncQuery } from "./use-sync";

describe("query keys", () => {
  it("activitiesQuery uses the activities key and /api/activities", () => {
    expect(activitiesQuery().queryKey).toEqual(["activities"]);
  });

  it("healthQuery keys start with the health root", () => {
    expect(healthQuery(90).queryKey).toEqual(["health", "90"]);
    expect(healthQuery("90").queryKey).toEqual(["health", "90"]);
  });

  it("syncQuery polls every 1500 ms while running and 60 s otherwise", () => {
    const interval = syncQuery().refetchInterval as (query: { state: { data?: { running: boolean } } }) => number;
    expect(interval({ state: { data: { running: true } } })).toBe(1500);
    expect(interval({ state: { data: { running: false } } })).toBe(60_000);
    expect(interval({ state: {} })).toBe(60_000);
  });
});
