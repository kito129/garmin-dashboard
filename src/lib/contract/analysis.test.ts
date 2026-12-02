import { describe, expect, it } from "vitest";
import { restBand } from "./analysis";

describe("restBand", () => {
  it("puts days between runs in the four fixed bands", () => {
    expect([0, 1, 2, 3, 4, 7, 8, 30].map(restBand)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });
});
