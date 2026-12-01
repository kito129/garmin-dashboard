import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { activities } from "@/lib/db/schema";
import { getNote } from "@/lib/queries/annotations";
import { PUT } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-note-route-"));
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

const put = (id: string, body: unknown) =>
  PUT(new Request(`http://x/api/activities/${id}/note`, { method: "PUT", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  } as never);

describe("/api/activities/[id]/note", () => {
  it("PUT /api/activities/abc/note answers 404 JSON", async () => {
    const res = await put("abc", { text: "hi" });

    expect(res.status).toBe(404);
    expect(typeof (await res.json()).error).toBe("string");
  });

  it("PUT with a non-string text answers 400 JSON", async () => {
    const res = await put("7", { text: 5 });

    expect(res.status).toBe(400);
    expect(typeof (await res.json()).error).toBe("string");
  });

  it("PUT trims the saved note", async () => {
    const res = await put("7", { text: "  easy run  " });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "easy run" });
    expect(getNote(7)).toBe("easy run");
  });

  it("PUT with a note over 10 000 characters answers 400 JSON", async () => {
    const res = await put("7", { text: "a".repeat(10_001) });

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("text: Notes are limited to 10000 characters");
  });
});
