import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { acquireLease } from "@/lib/jobs/lease";
import { POST } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-sync-route-"));
  vi.stubEnv("DATA_DIR", dir);
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("/api/sync", () => {
  it("POST while a sync holds the lock answers 409 busy", async () => {
    expect(acquireLease(getDb(), "sync_lock", "other", {}, 60_000)).toBe(true);
    const res = await POST(new Request("http://x/api/sync", { method: "POST" }), {} as never);

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "A sync is already running", code: "busy" });
  });
});
