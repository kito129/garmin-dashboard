import { describe, expect, it } from "vitest";
import { goalInput, planCreate } from "./plans";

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

describe("goalInput", () => {
  const goal = { name: "Race", sport: "running", eventDate: "2027-05-01" } as const;
  const message = (patch: object) => goalInput.safeParse({ ...goal, ...patch }).error?.issues[0]?.message;

  it("goalInput gives readable messages for the typed fields", () => {
    expect(message({ name: " " })).toBe("Name the goal");
    expect(message({ name: "x".repeat(81) })).toBe("Use at most 80 characters");
    expect(message({ distanceM: 0 })).toBe("The distance must be above 0");
    expect(message({ distanceM: 2_000_000 })).toBe("The distance is too long");
    expect(message({ elevGainM: -1 })).toBe("The elevation gain cannot be negative");
    expect(message({ elevGainM: 30_000 })).toBe("Use at most 20,000 m");
    expect(message({ targetTimeS: 0 })).toBe("The target time must be above 0");
    expect(message({ targetTimeS: 2_000_000 })).toBe("The target time is too long");
  });
});
