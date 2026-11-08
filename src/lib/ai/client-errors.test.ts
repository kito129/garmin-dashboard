import { describe, expect, it } from "vitest";
import { parseAiError } from "./client-errors";

describe("parseAiError", () => {
  it("reads a failed request's JSON body", () => {
    const error = new Error(
      JSON.stringify({
        error: "Model gpt-oss:20b is not installed",
        code: "model-missing",
        hint: "Run `ollama pull gpt-oss:20b`.",
      }),
    );
    expect(parseAiError(error)).toEqual({
      message: "Model gpt-oss:20b is not installed",
      hint: "Run `ollama pull gpt-oss:20b`.",
    });
  });

  it("reads an error sent inside the stream", () => {
    expect(
      parseAiError(
        new Error(JSON.stringify({ code: "memory", message: "Not enough memory", hint: "Pick a smaller model" })),
      ),
    ).toEqual({
      message: "Not enough memory",
      hint: "Pick a smaller model",
    });
  });

  it("keeps plain messages as they are", () => {
    expect(parseAiError(new Error("Failed to fetch"))).toEqual({ message: "Failed to fetch" });
  });
});
