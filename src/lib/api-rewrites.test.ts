import { describe, expect, it } from "vitest";
import { apiRewrites } from "./api-rewrites";

describe("apiRewrites", () => {
  it("forwards the ported paths to the api origin", () => {
    expect(apiRewrites("http://api:8000")).toEqual(
      ["/api/version", "/api/login", "/api/logout", "/api/me"].map((path) => ({
        source: path,
        destination: `http://api:8000${path}`,
      })),
    );
  });

  it("has no rewrites without an api origin", () => {
    expect(apiRewrites("")).toEqual([]);
  });
});
