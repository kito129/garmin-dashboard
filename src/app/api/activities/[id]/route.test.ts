import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { activities } from "@/lib/db/schema";
import { GET } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-activity-route-"));
  vi.stubEnv("DATA_DIR", dir);
  getDb()
    .insert(activities)
    .values({
      id: 7,
      typeKey: "running",
      sport: "running",
      startLocal: "2026-01-01 08:00:00",
      startUtc: 0,
      raw: {} as never,
      syncedAt: 0,
    })
    .run();
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (id: string) =>
  GET(new Request(`http://x/api/activities/${id}`), { params: Promise.resolve({ id }) } as never);

describe("/api/activities/[id]", () => {
  it("GET unknown id answers 404 JSON", async () => {
    const res = await get("999");

    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: expect.any(String) });
  });

  it("GET known id answers 200 without raw", async () => {
    const res = await get("7");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.activity.id).toBe(7);
    expect(body.activity).not.toHaveProperty("raw");
  });
});
