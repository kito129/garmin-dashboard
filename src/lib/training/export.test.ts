import { Decoder, Stream } from "@garmin/fitsdk";
import { describe, expect, it } from "vitest";
import { asciiName, encodeWorkout, fold, planCalendar, workoutFileName } from "./export";
import { trainingPaces } from "./vdot";
import { expandSpec } from "./workout";

// ---- FIT export tests -----------------------------------------------------------------------

const decode = (bytes: Uint8Array) => {
  const decoder = new Decoder(Stream.fromByteArray(Array.from(bytes)));
  expect(decoder.isFIT()).toBe(true);
  expect(decoder.checkIntegrity()).toBe(true);
  return decoder.read().messages;
};

describe("encodeWorkout", () => {
  it("writes intervals with pace targets and a repeat step that Garmin's decoder reads back", () => {
    const steps = expandSpec({ sport: "running", kind: "intervals", min: 55, work: { reps: 5, min: 3, zone: "I", recMin: 2 } }, { paces: trainingPaces(50), hrBounds: null });
    const m = decode(encodeWorkout({ id: 7, date: "2026-11-05", sport: "running", title: "Intervals 5×3'", durationS: 3300, steps })!);

    expect(m.fileIdMesgs![0]).toMatchObject({ type: "workout", serialNumber: 100_007 });
    expect(m.workoutMesgs![0]).toMatchObject({ sport: "running", wktName: "Intervals 5x3'", numValidSteps: 5 });
    const s = m.workoutStepMesgs!;
    expect(s.map((x) => x.intensity ?? x.durationType)).toEqual(["warmup", "interval", "recovery", "repeatUntilStepsCmplt", "cooldown"]);
    expect(s[0]).toMatchObject({ durationType: "time", durationTime: 1200, targetType: "speed" });
    // Decoded sub-fields: 3 minutes, and the interval pace band in m/s (3:50–4:00 /km).
    expect(s[1]!.durationTime).toBe(180);
    expect(s[1]!.customTargetSpeedLow).toBeCloseTo(1000 / 240, 2);
    expect(s[1]!.customTargetSpeedHigh).toBeCloseTo(1000 / 230, 2);
    expect(s[3]).toMatchObject({ durationStep: 1, repeatSteps: 5 });
  });

  it("uses heart-rate targets, distance steps and the pool length for swims", () => {
    const ride = decode(
      encodeWorkout({
        id: 1,
        date: "2026-11-05",
        sport: "cycling",
        title: "Threshold",
        durationS: 3600,
        steps: [{ kind: "work", duration: { type: "time", seconds: 600 }, target: { type: "hr", low: 158, high: 178 } }],
      })!,
    );
    expect(ride.workoutStepMesgs![0]).toMatchObject({ targetType: "heartRate", customTargetHeartRateLow: 258, customTargetHeartRateHigh: 278 });

    const swim = decode(
      encodeWorkout({ id: 2, date: "2026-11-06", sport: "swimming", title: "Easy swim", durationS: null, steps: [{ kind: "work", duration: { type: "distance", meters: 400 } }] })!,
    );
    expect(swim.workoutMesgs![0]).toMatchObject({ sport: "swimming", subSport: "lapSwimming", poolLength: 25 });
    expect(swim.workoutStepMesgs![0]).toMatchObject({ durationType: "distance", durationDistance: 400 });
  });

  it("falls back to one timed step, and skips sports a watch cannot follow", () => {
    const m = decode(encodeWorkout({ id: 3, date: "2026-11-07", sport: "strength", title: "Strength", durationS: 2100, steps: null })!);
    expect(m.workoutMesgs![0]).toMatchObject({ sport: "training", subSport: "strengthTraining" });
    expect(m.workoutStepMesgs![0]).toMatchObject({ durationType: "time", durationTime: 2100, targetType: "open" });
    expect(encodeWorkout({ id: 4, date: "2026-11-07", sport: "racket", title: "Padel", durationS: 5400, steps: null })).toBeNull();
  });

  it("writes runs of a trail plan as trail runs", () => {
    const run = { id: 5, date: "2026-11-08", sport: "running" as const, title: "Long run", durationS: 5400, steps: null };
    expect(decode(encodeWorkout(run, { trail: true })!).workoutMesgs![0]).toMatchObject({ sport: "running", subSport: "trail" });
    expect(decode(encodeWorkout(run)!).workoutMesgs![0]).toMatchObject({ subSport: "generic" });
  });

  it("names files and workouts in plain ASCII", () => {
    expect(asciiName("Côte di Varzo · ripetute", 20)).toBe("Cote di Varzo ripetu");
    expect(asciiName("Long run with about 178 m of climbing", 20)).toBe("Long run with about");
    expect(workoutFileName({ date: "2026-11-05", title: "Intervals 5×3'" })).toBe("RRC-2026-11-05-intervals-5x3.fit");
  });
});

// ---- ICS export tests -----------------------------------------------------------------------

const now = new Date("2026-10-24T09:30:00Z");

describe("planCalendar", () => {
  const ics = planCalendar(
    { name: "Sgamelaa, 2027" },
    [
      {
        id: 12,
        date: "2026-11-05",
        sport: "running",
        title: "Intervals 5×3'",
        description: "Flat loop; bring gels",
        durationS: 3300,
        steps: [{ kind: "repeat", reps: 5, steps: [{ kind: "work", duration: { type: "time", seconds: 180 } }] }],
      },
    ],
    { id: 3, name: "Sgamelaa", eventDate: "2027-04-18" },
    now,
  );

  it("writes all-day events with an exclusive end date, CRLF lines and stable UIDs", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
    expect(ics).toContain("UID:workout-12@rrc\r\nDTSTAMP:20261024T093000Z\r\nDTSTART;VALUE=DATE:20261105\r\nDTEND;VALUE=DATE:20261106");
    expect(ics).toContain("SUMMARY:Running · Intervals 5×3' · 55 min");
    expect(ics).toContain("UID:goal-3@rrc");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270418");
  });

  it("escapes commas, semicolons and line breaks", () => {
    expect(ics).toContain("X-WR-CALNAME:Sgamelaa\\, 2027");
    expect(ics).toMatch(/DESCRIPTION:.*\\n\\nFlat loop\; bring gels/);
  });
});

describe("fold", () => {
  it("keeps lines within 75 octets without splitting characters", () => {
    const folded = fold(`SUMMARY:${"è".repeat(60)}`);
    const lines = folded.split("\r\n");
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
    expect(lines.slice(1).every((l) => l.startsWith(" "))).toBe(true);
    expect(lines.map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(`SUMMARY:${"è".repeat(60)}`);
  });
});
