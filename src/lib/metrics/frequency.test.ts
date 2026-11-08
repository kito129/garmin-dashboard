import { describe, expect, it } from "vitest";
import { workoutFrequency } from "./frequency";
import type { VolumeInput } from "./load";

const run = (startLocal: string): VolumeInput => ({
  startLocal,
  trainingLoad: 100,
  sport: "running",
  distanceM: 10_000,
  movingS: 3600,
  durationS: 3700,
  elevGainM: 50,
});

describe("workoutFrequency weekdays", () => {
  it("has a bar for each day, Monday first, with the full name for the tooltip", () => {
    const { weekdays } = workoutFrequency(
      [run("2026-10-19 07:00:00"), run("2026-10-19 18:00:00"), run("2026-10-25 07:00:00")],
      "2026-10-01",
      "2026-10-31",
    );
    expect(weekdays.map((b) => b.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(weekdays.map((b) => b.value)).toEqual([2, 0, 0, 0, 0, 0, 1]);
    expect(weekdays[0].title).toBe("Monday");
  });
});

describe("workoutFrequency months", () => {
  const labels = (from: string, to: string) => workoutFrequency([], from, to).months.map((m) => m.label);

  it("spells the year out up to twelve months, on the first bar and each January", () => {
    const months = labels("2026-01-01", "2026-12-31");
    expect(months).toHaveLength(12);
    expect(months[0]).toBe("Jan\n2026");
    expect(months.slice(1)).toEqual(["Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  });

  it("shortens the year from thirteen months up to twenty-four", () => {
    const thirteen = labels("2025-12-01", "2026-12-31");
    expect(thirteen).toHaveLength(13);
    expect(thirteen[0]).toBe("Dec\n'25");
    expect(thirteen[1]).toBe("Jan\n'26");
    expect(thirteen[2]).toBe("Feb");
    const twentyFour = labels("2025-01-01", "2026-12-31");
    expect(twentyFour).toHaveLength(24);
    expect(twentyFour[0]).toBe("Jan\n'25");
    expect(twentyFour[12]).toBe("Jan\n'26");
  });

  it("marks only the Januaries, by year, from twenty-five months on", () => {
    const months = labels("2024-12-01", "2026-12-31");
    expect(months).toHaveLength(25);
    expect(months.filter(Boolean)).toEqual(["2025", "2026"]);
    expect(months[0]).toBe("");
    expect(months[1]).toBe("2025");
  });

  it("names the month in full for the tooltip and flags the months a range cuts short", () => {
    const { months } = workoutFrequency(
      [run("2026-10-20 07:00:00"), run("2026-12-01 07:00:00")],
      "2026-10-15",
      "2026-12-10",
    );
    expect(months.map((m) => [m.title, m.value])).toEqual([
      ["October 2026", 1],
      ["November 2026", 0],
      ["December 2026", 1],
    ]);
    expect(months.map((m) => m.muted)).toEqual([true, false, true]);
    expect(months[0].note).toBe("Partial month");
    expect(months[1].note).toBeUndefined();
  });
});
