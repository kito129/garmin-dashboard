import { describe, expect, it } from "vitest";
import { apiRewrites } from "./api-rewrites";

describe("apiRewrites", () => {
  it("forwards /api/version to the api origin", () => {
    expect(apiRewrites("http://api:8000")).toEqual([
      { source: "/api/version", destination: "http://api:8000/api/version" },
    ]);
  });

  it("has no rewrites without an api origin", () => {
    expect(apiRewrites("")).toEqual([]);
  });
});
