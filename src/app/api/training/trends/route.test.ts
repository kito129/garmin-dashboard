import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { activities } from "@/lib/db/schema";
import { GET } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-trends-route-"));
  vi.stubEnv("DATA_DIR", dir);
  getDb()
    .insert(activities)
    .values({
      id: 7,
      typeKey: "running",
      sport: "running",
      startLocal: "2026-01-01 08:00:00",
      startUtc: 0,
      trainingLoad: 50,
      raw: {} as never,
      syncedAt: 0,
    })
    .run();
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (query: string) => GET(new Request(`http://x/api/training/trends?${query}`), {} as never);

describe("/api/training/trends", () => {
  it("GET answers 400 on a bad period", async () => {
    const res = await get("to=2026-02-01&sport=all&period=year&metric=time");

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining("period") });
  });

  it("GET answers the trends from the earliest activity when from is omitted", async () => {
    const res = await get("to=2026-02-01&sport=all&period=month&metric=load");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.from).toBe("2026-01-01");
    expect(body.volume.bySport.running).toEqual([50, 0]);
  });
});
