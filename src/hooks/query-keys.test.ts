import { describe, expect, it } from "vitest";
import { activitiesQuery, activityQuery, referencesQuery, searchQuery, searchUrl } from "./use-activities";
import { bestEffortsQuery } from "./use-best-efforts";
import { coachKeys, threadQuery, threadsQuery } from "./use-coach";
import { compareQuery } from "./use-compare";
import { healthQuery } from "./use-health";
import { planningQuery, planWeekQuery } from "./use-plans";
import { planProposalsQuery, proposalQuery } from "./use-proposals";
import { syncQuery } from "./use-sync";
import { trendsQuery } from "./use-trends";
import { versionQuery } from "./use-version";
import { workoutPreviewQuery } from "./use-workouts";

describe("query keys", () => {
  it("activitiesQuery uses the activities key and /api/activities", () => {
    expect(activitiesQuery().queryKey).toEqual(["activities"]);
  });

  it("activityQuery key is activities, id", () => {
    expect(activityQuery(12).queryKey).toEqual(["activities", 12]);
  });

  it("compareQuery root is compare", () => {
    expect(compareQuery([3, 1]).queryKey).toEqual(["compare", "3,1"]);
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

  it("planWeekQuery key is plan-week, planId, weekStart", () => {
    expect(planWeekQuery(7, "2026-11-02").queryKey).toEqual(["plan-week", 7, "2026-11-02"]);
  });

  it("planningQuery polls every 4 s while a plan is generating", () => {
    const interval = planningQuery().refetchInterval as (query: { state: { data?: unknown } }) => number | false;
    expect(interval({ state: { data: { plans: [{ generating: true }] } } })).toBe(4_000);
    expect(interval({ state: { data: { plans: [{ generating: false }] } } })).toBe(false);
    expect(interval({ state: {} })).toBe(false);
  });

  it("proposalsQuery keys start with proposals", () => {
    expect(proposalQuery(3).queryKey).toEqual(["proposals", 3]);
    expect(planProposalsQuery(5).queryKey).toEqual(["proposals", "plan", 5]);
  });

  it("threadsQuery uses the coach-threads key", () => {
    expect(threadsQuery().queryKey).toEqual(["coach-threads"]);
  });

  it("coachKeys.list stays coach-threads", () => {
    expect(coachKeys.list).toEqual(["coach-threads"]);
    expect(threadQuery("abc").queryKey).toEqual(["coach-thread", "abc"]);
    expect(threadQuery("abc")).toMatchObject({ staleTime: 0, gcTime: 0 });
  });

  it("trendsQuery keys every param under activities, trends", () => {
    const params = { to: "2026-11-18", sport: "all", period: "week", metric: "time" } as const;
    expect(trendsQuery(params).queryKey).toEqual(["activities", "trends", params]);
  });

  it("trendsQuery keeps the previous trends only while the measure and period stay the same", () => {
    const params = { to: "2026-11-18", sport: "all", period: "week", metric: "time" } as const;
    const placeholder = trendsQuery(params).placeholderData as (prev: unknown, query?: unknown) => unknown;
    const previous = (p: object) => ({ queryKey: ["activities", "trends", { ...params, ...p }] });
    expect(placeholder("old", previous({ sport: "running", from: "2026-05-18" }))).toBe("old");
    expect(placeholder("old", previous({ metric: "distance" }))).toBeUndefined();
    expect(placeholder("old", previous({ period: "month" }))).toBeUndefined();
    expect(placeholder(undefined, undefined)).toBeUndefined();
  });

  it("bestEffortsQuery keys every param under activities, best-efforts", () => {
    const params = { from: "2025-11-18", to: "2026-11-18" };
    expect(bestEffortsQuery(params).queryKey).toEqual(["activities", "best-efforts", params]);
  });

  it("bestEffortsQuery keeps the previous efforts while the range changes", () => {
    const placeholder = bestEffortsQuery({ to: "2026-11-18" }).placeholderData as (prev: unknown) => unknown;
    expect(placeholder("old")).toBe("old");
  });

  it("searchQuery keys every param under activities, search and keeps the previous rows", () => {
    const params = { sports: ["running" as const], from: "2026-10-19", q: "lake", textAll: true, limit: null };
    const query = searchQuery(params);
    expect(query.queryKey).toEqual(["activities", "search", params]);
    expect((query.placeholderData as (prev: unknown) => unknown)("old")).toBe("old");
  });

  it("searchUrl encodes sports as a comma list, no limit as none and leaves out empty params", () => {
    expect(
      searchUrl({ sports: ["running", "cycling"], from: "2026-10-19", q: "lake", textAll: true, limit: null }),
    ).toBe("/api/activities/search?sports=running%2Ccycling&from=2026-10-19&q=lake&textAll=true&limit=none");
    expect(searchUrl({ from: "2026-11-04", to: "2026-12-02", limit: null })).toBe(
      "/api/activities/search?from=2026-11-04&to=2026-12-02&limit=none",
    );
    expect(searchUrl({ sports: [], q: "", limit: 5, similarTo: 9 })).toBe("/api/activities/search?similarTo=9&limit=5");
  });

  it("referencesQuery keys every param under activities, references and keeps the previous choices", () => {
    const params = { sport: "running" as const, distanceKm: 21.1, before: "2027-03-01", includeId: 4 };
    const query = referencesQuery(params);
    expect(query.queryKey).toEqual(["activities", "references", params]);
    expect((query.placeholderData as (prev: unknown) => unknown)("old")).toBe("old");
  });

  it("workoutPreviewQuery keys the spec and plan, keeps the previous text and waits for a spec", () => {
    const spec = { sport: "running" as const, kind: "easy", min: 45 };
    const query = workoutPreviewQuery(spec, 7);
    expect(query.queryKey).toEqual(["workout-preview", spec, 7]);
    expect(query.enabled).toBe(true);
    expect((query.placeholderData as (prev: unknown) => unknown)("old")).toBe("old");
    expect(workoutPreviewQuery(null, 7).enabled).toBe(false);
    expect(query.retry).toBe(false);
    expect(query.staleTime).toBe(0);
  });

  it("versionQuery asks the api once and does not retry", () => {
    expect(versionQuery().queryKey).toEqual(["version"]);
    expect(versionQuery().retry).toBe(false);
  });
});
