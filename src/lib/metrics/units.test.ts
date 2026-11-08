import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDistance,
  formatDuration,
  formatHM,
  formatHours,
  formatMinutes,
  formatPace,
  formatSpeed,
  formatSportSpeed,
  paceSeconds,
} from "./units";

describe("formatDuration", () => {
  it("formats minutes and hours", () => {
    expect(formatDuration(312)).toBe("5:12");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(59.6)).toBe("1:00");
    expect(formatDuration(null)).toBe("–");
  });
});

describe("formatDistance", () => {
  it("uses meters below 1 km and km above", () => {
    expect(formatDistance(850.4)).toBe("850 m");
    expect(formatDistance(7463.93)).toBe("7.46 km");
    expect(formatDistance(123_456)).toBe("123 km");
    expect(formatDistance(7463.93, false)).toBe("7.46");
    expect(formatDistance(0)).toBe("–");
  });
});

describe("pace and speed", () => {
  it("converts m/s to pace per km and per 100 m", () => {
    expect(paceSeconds(2.981)).toBeCloseTo(335.5, 1);
    expect(formatPace(2.981)).toBe("5:35 /km");
    expect(formatPace(1, 100)).toBe("1:40 /100m");
  });

  it("hides pace when standing still", () => {
    expect(formatPace(0)).toBe("–");
    expect(formatPace(0.2)).toBe("–");
  });

  it("formats km/h and picks the right figure per sport", () => {
    expect(formatSpeed(6.084)).toBe("21.9 km/h");
    expect(formatSportSpeed("running", 2.981)).toBe("5:35 /km");
    expect(formatSportSpeed("cycling", 6.084)).toBe("21.9 km/h");
    expect(formatSportSpeed("swimming", 1)).toBe("1:40 /100m");
    expect(formatSportSpeed("racket", 0.17)).toBe("–");
  });
});

describe("dates", () => {
  it("keeps Garmin's local wall-clock time", () => {
    expect(formatDate("2026-10-22 18:11:54")).toBe("Thu, 22 Oct 2026");
    expect(formatDate("2026-10-22 18:11:54", true)).toBe("Thu, 22 Oct 2026, 18:11");
  });

  it("formats total hours and hour-minute durations", () => {
    expect(formatHours(5400)).toBe("1.5 h");
    expect(formatHM(22320)).toBe("6h 12m");
    expect(formatHM(3540)).toBe("0h 59m");
  });

  it("shows session lengths in minutes under an hour", () => {
    expect(formatMinutes(2700)).toBe("45 min");
    expect(formatMinutes(5400)).toBe("1h 30m");
    expect(formatMinutes(null)).toBe("–");
  });
});
