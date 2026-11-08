import { describe, expect, it } from "vitest";
import { MODELS, modelFor, resolveParams } from "./plan-params";

describe("resolveParams", () => {
  it("gives the classic model when nothing is chosen, and lets single values be overridden", () => {
    expect(resolveParams()).toMatchObject({
      growth: 1.1,
      cutbackEvery: 4,
      cutback: 0.75,
      lowShare: 0.8,
      quality: null,
    });
    expect(resolveParams("classic", { growth: 1.05 }).growth).toBe(1.05);
  });

  it("makes the return-to-running model the most careful one", () => {
    const back = resolveParams("return");
    for (const id of MODELS.filter((m) => m !== "return")) {
      const other = resolveParams(id);
      expect(back.growth).toBeLessThanOrEqual(other.growth);
      expect(back.lowShare).toBeGreaterThanOrEqual(other.lowShare);
    }
    expect(back.quality?.base).toBe(0);
  });

  it("asks a sub-threshold week for more quality sessions but softer ones", () => {
    expect(resolveParams("threshold").qualityStyle).toBe("threshold");
    expect(resolveParams("threshold").quality!.build).toBeGreaterThanOrEqual(2);
  });
});

describe("modelFor", () => {
  it("picks per race when the plan says auto: vertical for mountain races, pyramidal for road ones", () => {
    expect(modelFor("auto", { kind: "half", trail: true })).toBe("vertical");
    expect(modelFor("auto", { kind: "half", trail: false })).toBe("pyramidal");
    expect(modelFor("auto", { kind: "general", trail: false })).toBe("classic");
    expect(modelFor("polarized", { kind: "half", trail: true })).toBe("polarized");
    expect(modelFor(undefined, { kind: "half", trail: true })).toBe("classic");
  });

  it("starts with the return-to-running model while an injury is not resolved", () => {
    expect(modelFor("auto", { kind: "half", trail: false }, { injured: true })).toBe("return");
    expect(modelFor("vertical", { kind: "half", trail: true }, { injured: true })).toBe("vertical"); // an explicit choice wins
  });
});
