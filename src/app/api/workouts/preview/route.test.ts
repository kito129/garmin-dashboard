import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { activities, activityFit } from "@/lib/db/schema";
import { createGoal, createPlan } from "@/lib/queries/plans";
import { setSetting } from "@/lib/queries/settings";
import { POST } from "./route";

let dir: string;
let roadPlanId: number;
let trailPlanId: number;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-workout-preview-route-"));
  vi.stubEnv("DATA_DIR", dir);
  const db = getDb();
  // A known VDOT gives paces; the watch zones of a run give heart-rate bounds.
  setSetting("training.vdot", { value: 50, setAt: "2026-11-01" });
  db.insert(activities)
    .values({
      id: 1,
      typeKey: "running",
      sport: "running",
      startLocal: "2026-11-01 08:00:00",
      startUtc: Date.parse("2026-11-01T08:00:00Z"),
      distanceM: 10000,
      durationS: 3000,
      raw: {} as never,
      syncedAt: 0,
    })
    .run();
  db.insert(activityFit)
    .values({
      activityId: 1,
      timeInZone: [{ referenceMesg: "session", hrZoneHighBoundary: [100, 120, 140, 160, 180, 195] }],
      parsedAt: 0,
    })
    .run();
  const plan = { startDate: "2026-11-01", endDate: "2027-03-01" };
  roadPlanId = createPlan({ name: "Road", goalId: null, ...plan }).id;
  const trail = createGoal({
    name: "Mountain",
    sport: "running",
    eventDate: "2027-03-01",
    distanceM: 30000,
    elevGainM: 2000,
  });
  trailPlanId = createPlan({ name: "Trail", goalId: trail.id, ...plan }).id;
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const spec = {
  sport: "running",
  kind: "intervals",
  min: 50,
  work: { reps: 4, min: 4, zone: "T", recMin: 2 },
};
const post = (body: unknown) =>
  POST(new Request("http://x/api/workouts/preview", { method: "POST", body: JSON.stringify(body) }), {} as never);

describe("/api/workouts/preview", () => {
  it("preview expands a run spec with the plan's zones", async () => {
    const road = await post({ spec, planId: roadPlanId });
    expect(road.status).toBe(200);
    const roadBody = await road.json();
    expect(roadBody.durationS).toBe(3000);
    expect(roadBody.steps.map((s: { kind: string }) => s.kind)).toEqual(["warmup", "repeat", "cooldown"]);
    expect(roadBody.text).toContain("/km");

    // A trail plan follows heart rate, as the server does when it saves.
    const trail = await (await post({ spec, planId: trailPlanId })).json();
    expect(trail.text).toContain("bpm");
    expect(trail.text).not.toContain("/km");
  });

  it("preview works without a plan", async () => {
    const res = await post({ spec });
    expect(res.status).toBe(200);
    expect((await res.json()).text).toContain("/km");
  });

  it("answers 404 for a plan that does not exist", async () => {
    expect((await post({ spec, planId: 9999 })).status).toBe(404);
  });

  it("answers 400 for a bad spec or plan id", async () => {
    expect((await post({ spec: { ...spec, min: 2 } })).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect((await post({ spec, planId: -1 })).status).toBe(400);
  });

  it("is a static segment next to workouts/[id], so [id] does not capture it", () => {
    const api = path.resolve(__dirname, "..");
    expect(fs.existsSync(path.join(api, "preview", "route.ts"))).toBe(true);
    expect(fs.existsSync(path.join(api, "[id]", "route.ts"))).toBe(true);
  });
});
