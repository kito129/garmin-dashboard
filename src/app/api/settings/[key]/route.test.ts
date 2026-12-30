import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_HEIGHTS, CHART_VIEWS, MAX_OVERLAY_METRICS, sportChartPrefs } from "@/lib/charts/prefs";
import { isSettingKey } from "@/lib/contract/settings";
import { SPORTS } from "@/lib/metrics/sport";
import { METRIC_KEYS } from "@/lib/metrics/stream-metrics";
import { DELETE, GET, PUT } from "./route";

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

// The same requests and answers run against the api in backend/tests/test_settings_api.py.
type Step = {
  method: string;
  key: string;
  send?: string;
  fill?: { text: string; times: number };
  status: number;
  json?: unknown;
  errorPrefix?: string;
  maxErrorLength?: number;
};

const parity = JSON.parse(
  fs.readFileSync(new URL("../../../../../openapi/settings-parity.json", import.meta.url), "utf8"),
) as { keys: string[]; chartPrefs: object; maxBytes: number; cases: { name: string; steps: Step[] }[] };

describe("settings parity with the api", () => {
  const handlers: Record<string, typeof GET> = { GET, PUT, DELETE };

  const send = (method: string, key: string, body?: string) =>
    handlers[method](new Request(`http://x/api/settings/${key}`, { method, body }), {
      params: Promise.resolve({ key }),
    } as never);

  beforeEach(async () => {
    for (const key of parity.keys) await send("DELETE", key);
  });

  it("knows the same keys and chart lists", () => {
    expect(parity.keys.filter(isSettingKey)).toEqual(parity.keys);
    expect({
      sports: [...SPORTS],
      metrics: [...METRIC_KEYS],
      views: [...CHART_VIEWS],
      heights: [...CHART_HEIGHTS],
      fields: Object.keys(sportChartPrefs.shape),
      maxOverlay: MAX_OVERLAY_METRICS,
    }).toEqual(parity.chartPrefs);
  });

  it.each(parity.cases)("$name", async ({ steps }) => {
    for (const [number, step] of steps.entries()) {
      const body = step.fill ? step.send?.replace("{fill}", step.fill.text.repeat(step.fill.times)) : step.send;
      const response = await send(step.method, step.key, body);
      const where = `step ${number}: ${step.method} ${step.key} ${step.send ?? ""}`;
      const text = await response.text();

      expect(response.status, where).toBe(step.status);
      if (step.errorPrefix !== undefined) {
        const { error } = JSON.parse(text);
        expect(error.startsWith(step.errorPrefix), where).toBe(true);
        expect(error.length, where).toBeLessThanOrEqual(step.maxErrorLength ?? parity.maxBytes);
      } else if (step.json !== undefined) expect(JSON.parse(text), where).toEqual(step.json);
      else expect(text, where).toBe("");
    }
  });

  it("accepts a body of the maximum size and refuses one more byte", async () => {
    const filler = "x".repeat(parity.maxBytes - '{"value": ""}'.length);

    expect((await send("PUT", "dashboard.layout", `{"value": "${filler}"}`)).status).toBe(200);
    const res = await send("PUT", "dashboard.layout", `{"value": "${filler}x"}`);

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "Too large" });
  });
});
