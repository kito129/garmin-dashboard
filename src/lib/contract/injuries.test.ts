import { describe, expect, it } from "vitest";
import { injuryInput, painInput } from "./injuries";

const injury = { area: "knee", kind: "iliotibial band syndrome", startDate: "2026-11-01", status: "active" };

describe("injuryInput", () => {
  it("injuryInput trims area", () => {
    expect(injuryInput.parse({ ...injury, area: "  knee " }).area).toBe("knee");
  });

  it("injuryInput names the area and the injury when they are empty", () => {
    expect(injuryInput.safeParse({ ...injury, area: "  " }).error?.issues[0]).toMatchObject({
      path: ["area"],
      message: "Name the area",
    });
    expect(injuryInput.safeParse({ ...injury, kind: "" }).error?.issues[0]).toMatchObject({
      path: ["kind"],
      message: "Describe the injury",
    });
  });

  it("injuryInput reports a bad start date on startDate", () => {
    expect(injuryInput.safeParse({ ...injury, startDate: "" }).error?.issues[0]).toMatchObject({
      path: ["startDate"],
      message: "Use YYYY-MM-DD",
    });
  });
});

describe("painInput", () => {
  it("painInput reports a missing scale on during", () => {
    const r = painInput.safeParse({ date: "2026-11-02", during: null, nextMorning: null });
    expect(r.error?.issues[0]).toMatchObject({
      path: ["during"],
      message: "Give the pain during the activity or the morning after",
    });
  });

  it("painInput reports a bad date on date", () => {
    expect(painInput.safeParse({ date: "", during: 3 }).error?.issues[0]).toMatchObject({
      path: ["date"],
      message: "Use YYYY-MM-DD",
    });
  });
});
