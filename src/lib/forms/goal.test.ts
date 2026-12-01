import { describe, expect, it } from "vitest";
import { goalForm, parseDuration } from "./goal";

const valid = {
  name: "Sgamelaa 2027",
  sport: "running",
  eventDate: "2027-05-01",
  distanceKm: "",
  elevGainM: "",
  targetTime: "",
  priority: "A",
  tentative: false,
  referenceActivityId: "",
  notes: "",
} as const;

describe("goalForm", () => {
  it("parseDuration reads h:mm:ss and mm:ss", () => {
    expect(parseDuration("1:45:00")).toBe(6300);
    expect(parseDuration("45:30")).toBe(2730);
    expect(parseDuration("105")).toBe(6300);
    expect(parseDuration("  ")).toBeNull();
    expect(parseDuration("1:x")).toBeNull();
    expect(parseDuration("1:2:3:4")).toBeNull();
  });

  it("goalForm converts km and duration and maps tentative", () => {
    const r = goalForm.safeParse({
      ...valid,
      distanceKm: "21.1",
      elevGainM: "350",
      targetTime: "1:45:00",
      tentative: true,
      referenceActivityId: "42",
      notes: "flat",
    });
    expect(r.data).toEqual({
      name: "Sgamelaa 2027",
      sport: "running",
      eventDate: "2027-05-01",
      distanceM: 21_100,
      elevGainM: 350,
      targetTimeS: 6300,
      priority: "A",
      notes: "flat",
      dateStatus: "tentative",
      referenceActivityId: 42,
    });
  });

  it("goalForm turns empty optional fields into null", () => {
    expect(goalForm.safeParse(valid).data).toEqual({
      name: "Sgamelaa 2027",
      sport: "running",
      eventDate: "2027-05-01",
      distanceM: null,
      elevGainM: null,
      targetTimeS: null,
      priority: "A",
      notes: null,
      dateStatus: "confirmed",
      referenceActivityId: null,
    });
  });

  it("goalForm reports a zero distance on distanceKm", () => {
    const r = goalForm.safeParse({ ...valid, distanceKm: "0" });
    expect(r.error?.issues[0]?.path).toEqual(["distanceKm"]);
    expect(r.error?.issues[0]?.message).toBe("The distance must be above 0");
  });

  it("goalForm reports a bad time on targetTime", () => {
    const r = goalForm.safeParse({ ...valid, targetTime: "fast" });
    expect(r.error?.issues).toHaveLength(1);
    expect(r.error?.issues[0]).toMatchObject({ path: ["targetTime"], message: "Use h:mm:ss" });
  });

  it("goalForm keeps a decimal distance in meters", () => {
    expect(goalForm.safeParse({ ...valid, distanceKm: "21.0975" }).data?.distanceM).toBe(21_097.5);
  });

  it("goalForm reports contract rules on the form field names", () => {
    const path = (patch: object) => goalForm.safeParse({ ...valid, ...patch }).error?.issues[0]?.path;
    expect(path({ elevGainM: "-1" })).toEqual(["elevGainM"]);
    expect(path({ targetTime: "0" })).toEqual(["targetTime"]);
    expect(path({ referenceActivityId: "1.5" })).toEqual(["referenceActivityId"]);
  });
});
