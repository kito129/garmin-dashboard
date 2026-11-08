import { describe, expect, it } from "vitest";
import { aiErrorResponse, AiUnavailableError, describeAiError } from "./errors";

const withStatus = (message: string, status: number) => Object.assign(new Error(message), { status });

describe("describeAiError", () => {
  it("explains an unreachable server", () => {
    const error = new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED 127.0.0.1:11434") });
    expect(describeAiError(error)).toMatchObject({ code: "unreachable", hint: expect.stringContaining("Ollama") });
  });

  it("suggests pulling a missing model", () => {
    expect(describeAiError(withStatus("model 'gpt-oss:20b' not found", 404), "gpt-oss:20b")).toEqual({
      code: "model-missing",
      message: "Model gpt-oss:20b is not installed",
      hint: "Run `ollama pull gpt-oss:20b`.",
    });
  });

  it("recognises memory, version, capability and cloud sign-in problems", () => {
    expect(describeAiError(new Error("model requires more system memory (15 GiB) than is available")).code).toBe(
      "memory",
    );
    expect(describeAiError(withStatus("this model requires a newer version of Ollama", 412)).code).toBe("outdated");
    expect(describeAiError(new Error("registry.ollama.ai/library/gemma3:27b does not support tools")).code).toBe(
      "capability",
    );
    expect(describeAiError(withStatus("unauthorized", 401)).code).toBe("cloud-auth");
  });

  it("passes through errors raised by our own checks", () => {
    const error = new AiUnavailableError("x is an Ollama Cloud model", "cloud-disabled", "Allow it in Settings");
    expect(describeAiError(error)).toEqual({
      code: "cloud-disabled",
      message: "x is an Ollama Cloud model",
      hint: "Allow it in Settings",
    });
  });

  it("answers preflight failures with JSON and a matching status", async () => {
    const res = aiErrorResponse(new AiUnavailableError("busy", "busy"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "busy", code: "busy" });
    expect(aiErrorResponse(new Error("fetch failed")).status).toBe(503);
  });
});
