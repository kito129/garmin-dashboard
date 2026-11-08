import { afterEach, describe, expect, it, vi } from "vitest";
import { getEnv } from "./env";

afterEach(() => vi.unstubAllEnvs());

describe("getEnv", () => {
  it("prefers GARMIN_API_KEY and falls back to API_KEY", () => {
    vi.stubEnv("GARMIN_API_KEY", undefined);
    vi.stubEnv("API_KEY", "k");
    expect(getEnv().garminApiKey).toBe("k");
    vi.stubEnv("GARMIN_API_KEY", "g");
    expect(getEnv().garminApiKey).toBe("g");
  });

  it("defaults DATA_DIR to data and SYNC_INTERVAL_MINUTES to 30", () => {
    vi.stubEnv("DATA_DIR", undefined);
    vi.stubEnv("SYNC_INTERVAL_MINUTES", undefined);
    expect(getEnv().dataDir).toBe("data");
    expect(getEnv().syncIntervalMinutes).toBe(30);
  });

  it("keeps SYNC_INTERVAL_MINUTES=0 so the scheduler can turn off", () => {
    vi.stubEnv("SYNC_INTERVAL_MINUTES", "0");
    expect(getEnv().syncIntervalMinutes).toBe(0);
  });

  it("falls back to 30 for a non-numeric SYNC_INTERVAL_MINUTES", () => {
    vi.stubEnv("SYNC_INTERVAL_MINUTES", "abc");
    expect(getEnv().syncIntervalMinutes).toBe(30);
  });

  it("drops AI_NUM_CTX below 2048", () => {
    vi.stubEnv("AI_NUM_CTX", "1024");
    expect(getEnv().aiNumCtx).toBeUndefined();
    vi.stubEnv("AI_NUM_CTX", "8192");
    expect(getEnv().aiNumCtx).toBe(8192);
  });
});
