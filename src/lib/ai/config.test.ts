import { afterEach, describe, expect, it, vi } from "vitest";
import { createDb } from "../db";
import { setSetting } from "../queries/settings";
import { aiConfig, DEFAULT_MODEL, isCloudModel, normalizeBaseUrl } from "./config";

afterEach(() => vi.unstubAllEnvs());

describe("aiConfig", () => {
  it("uses the defaults when nothing is configured", () => {
    vi.stubEnv("OLLAMA_BASE_URL", "");
    vi.stubEnv("AI_MODEL", "");
    vi.stubEnv("AI_NUM_CTX", "");
    const cfg = aiConfig(createDb(":memory:"));
    expect(cfg).toEqual({
      baseUrl: "http://localhost:11434",
      model: DEFAULT_MODEL,
      numCtx: 16384,
      allowCloud: false,
      language: "en",
      autoFeedback: false,
    });
  });

  it("lets env vars override defaults and settings override env vars", () => {
    vi.stubEnv("OLLAMA_BASE_URL", "http://host.docker.internal:11434/api/");
    vi.stubEnv("AI_MODEL", "qwen3.6:27b");
    vi.stubEnv("AI_NUM_CTX", "32768");
    const db = createDb(":memory:");
    expect(aiConfig(db)).toMatchObject({
      baseUrl: "http://host.docker.internal:11434",
      model: "qwen3.6:27b",
      numCtx: 32768,
    });

    setSetting("ai.model", "gemma3:27b", db);
    setSetting("ai.allowCloud", true, db);
    setSetting("ai.language", "it", db);
    expect(aiConfig(db)).toMatchObject({ model: "gemma3:27b", allowCloud: true, language: "it" });
  });

  it("ignores a context size that is not a sensible integer", () => {
    vi.stubEnv("AI_NUM_CTX", "lots");
    expect(aiConfig(createDb(":memory:")).numCtx).toBe(16384);
  });
});

describe("model names", () => {
  it("recognises Ollama Cloud tags", () => {
    expect(isCloudModel("kimi-k2.6:cloud")).toBe(true);
    expect(isCloudModel("gpt-oss:120b-cloud")).toBe(true);
    expect(isCloudModel("gpt-oss:20b")).toBe(false);
    expect(isCloudModel("cloudy:7b")).toBe(false);
  });

  it("normalises the server URL", () => {
    expect(normalizeBaseUrl("http://localhost:11434/")).toBe("http://localhost:11434");
    expect(normalizeBaseUrl(" http://localhost:11434/api ")).toBe("http://localhost:11434");
  });
});
