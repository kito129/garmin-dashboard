import { describe, expect, it } from "vitest";
import { fold, planCalendar } from "./ics";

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
    expect(ics).toContain(
      "UID:workout-12@rrc\r\nDTSTAMP:20261024T093000Z\r\nDTSTART;VALUE=DATE:20261105\r\nDTEND;VALUE=DATE:20261106",
    );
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
