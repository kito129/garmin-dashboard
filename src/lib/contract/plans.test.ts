import { describe, expect, it } from "vitest";
import { planCreate } from "./plans";

describe("planCreate", () => {
  it("planCreate reports end before start on endDate", () => {
    const r = planCreate.safeParse({ name: "Plan", goalId: null, startDate: "2026-12-07", endDate: "2026-12-01" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["endDate"]);
    expect(r.error?.issues[0]?.message).toBe("The plan must end after it starts");
  });

  it("planCreate asks for a name", () => {
    const r = planCreate.safeParse({ name: "  ", startDate: "2026-12-01", endDate: "2026-12-07" });
    expect(r.error?.issues[0]).toMatchObject({ path: ["name"], message: "Give the plan a name" });
  });
});
