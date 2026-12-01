import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PUT } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-settings-route-"));
  vi.stubEnv("DATA_DIR", dir);
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const put = (key: string, body: string) =>
  PUT(new Request(`http://x/api/settings/${key}`, { method: "PUT", body }), {
    params: Promise.resolve({ key }),
  } as never);

describe("PUT /api/settings/[key]", () => {
  it("PUT with a null body answers 400", async () => {
    const res = await put("ai.model", "null");

    expect(res.status).toBe(400);
  });

  it("PUT returns the stored, trimmed value", async () => {
    const res = await put("ai.model", JSON.stringify({ value: " gpt-oss " }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ key: "ai.model", value: "gpt-oss" });
  });
});
