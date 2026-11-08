import { addDays } from "../dates";
import { SPORT_LABELS, type Sport } from "../metrics/sport";
import { formatMinutes } from "../metrics/units";
import { describeSteps, type WorkoutStep } from "./workout";

// A plan as an iCalendar file (RFC 5545) for a one-off import: one all-day event per workout, plus
// the goal's race day.

export type CalendarWorkout = {
  id: number;
  date: string;
  sport: Sport;
  title: string;
  description: string | null;
  durationS: number | null;
  steps: WorkoutStep[] | null;
};

const escape = (text: string) =>
  text.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Lines longer than 75 octets continue on the next line after a space, never splitting a character.
export function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let octets = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    if (octets + size > (out.length ? 74 : 75)) {
      out.push(current);
      current = "";
      octets = 0;
    }
    current += ch;
    octets += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

const day = (date: string) => date.replaceAll("-", "");
const stamp = (now: Date) => `${now.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;

function event(uid: string, date: string, summary: string, description: string, now: Date) {
  return [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${day(date)}`,
    `DTEND;VALUE=DATE:${day(addDays(date, 1))}`,
    `SUMMARY:${escape(summary)}`,
    ...(description ? [`DESCRIPTION:${escape(description)}`] : []),
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ];
}

export function planCalendar(
  plan: { name: string },
  workouts: CalendarWorkout[],
  goal: { id: number; name: string; eventDate: string } | null,
  now = new Date(),
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Risotto Racing Coach//Training plan//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escape(plan.name)}`,
  ];
  for (const w of workouts) {
    const summary = [SPORT_LABELS[w.sport], w.title, w.durationS ? formatMinutes(w.durationS) : null]
      .filter(Boolean)
      .join(" · ");
    const description = [w.steps?.length ? describeSteps(w.steps) : null, w.description].filter(Boolean).join("\n\n");
    lines.push(...event(`workout-${w.id}@rrc`, w.date, summary, description, now));
  }
  if (goal) lines.push(...event(`goal-${goal.id}@rrc`, goal.eventDate, `🏁 ${goal.name}`, "", now));
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
