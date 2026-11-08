import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiConfig } from "./config";
import { listModels, ollamaVersion } from "./ollama";
import { prepareModel } from "./provider";

// A fake Ollama server: /api/version, /api/tags and /api/show, the way 0.17 answers them.
function fakeOllama(models: Record<string, string[]>) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === "/api/version") return Response.json({ version: "0.17.5" });
    if (path === "/api/tags") {
      return Response.json({
        models: Object.keys(models).map((name) => ({
          name,
          size: 14_000_000_000,
          ...(name.endsWith("cloud") ? { remote_host: "https://ollama.com:443" } : {}),
          details: { family: name.split(":")[0], parameter_size: "20.9B", quantization_level: "MXFP4" },
        })),
      });
    }
    if (path === "/api/show") {
      const { model } = JSON.parse(String(init?.body));
      if (!models[model]) return Response.json({ error: `model '${model}' not found` }, { status: 404 });
      return Response.json({ capabilities: models[model], model_info: { "gptoss.context_length": 131072 } });
    }
    return new Response("not found", { status: 404 });
  });
}

const cfg = (model: string, allowCloud = false): AiConfig => ({
  baseUrl: `http://ollama-${Math.random().toString(36).slice(2)}:11434`, // fresh capability cache per test
  model,
  numCtx: 16384,
  allowCloud,
  language: "en",
  autoFeedback: false,
});

afterEach(() => vi.unstubAllGlobals());

describe("ollama client", () => {
  it("lists models with capabilities and marks cloud models", async () => {
    vi.stubGlobal(
      "fetch",
      fakeOllama({ "gpt-oss:20b": ["completion", "tools", "thinking"], "kimi-k2.6:cloud": ["completion", "tools"] }),
    );
    const { baseUrl } = cfg("x");
    expect(await ollamaVersion(baseUrl)).toBe("0.17.5");
    const models = await listModels(baseUrl);
    expect(models).toHaveLength(2);
    expect(models[0]).toMatchObject({
      name: "gpt-oss:20b",
      cloud: false,
      capabilities: ["completion", "tools", "thinking"],
      contextLength: 131072,
    });
    expect(models[1]).toMatchObject({ name: "kimi-k2.6:cloud", cloud: true });
  });
});

describe("prepareModel", () => {
  it("refuses cloud models unless they are allowed", async () => {
    vi.stubGlobal("fetch", fakeOllama({ "kimi-k2.6:cloud": ["completion", "tools"] }));
    await expect(prepareModel({}, cfg("kimi-k2.6:cloud"))).rejects.toMatchObject({ code: "cloud-disabled" });
    await expect(prepareModel({}, cfg("kimi-k2.6:cloud", true))).resolves.toMatchObject({ name: "kimi-k2.6:cloud" });
  });

  it("requires tool calling when asked to", async () => {
    vi.stubGlobal("fetch", fakeOllama({ "gemma3:27b": ["completion", "vision"] }));
    await expect(prepareModel({ require: "tools" }, cfg("gemma3:27b"))).rejects.toMatchObject({ code: "capability" });
    await expect(prepareModel({}, cfg("gemma3:27b"))).resolves.toMatchObject({
      capabilities: ["completion", "vision"],
    });
  });

  it("fails with a 404 for a model that is not installed", async () => {
    vi.stubGlobal("fetch", fakeOllama({}));
    await expect(prepareModel({}, cfg("gpt-oss:20b"))).rejects.toMatchObject({ status: 404 });
  });
});
