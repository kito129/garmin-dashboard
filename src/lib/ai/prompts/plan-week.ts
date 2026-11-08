import { SPORT_LABELS, type Sport } from "../../metrics/sport";
import { formatDuration } from "../../metrics/units";
import { WEEKDAYS } from "../../training/plan-schemas";
import type { DraftWorkout } from "../../training/validate";
import { KINDS, SPEC_ZONES } from "../../training/workout";
import type { AthleteProfile } from "../profile";

export const PLAN_WEEK_VERSION = 1;

export const PLAN_WEEK_INSTRUCTIONS = `You are an endurance coach writing one week of a training plan. You get the week's targets, the athlete's calendar and a draft week that already follows every rule. Improve the draft where it helps the athlete (variety, the order of sessions, their notes), or return it unchanged. Answer only with JSON in the requested shape.`;

const dayName = (weekStart: string, date: string) =>
  WEEKDAYS[Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${weekStart}T12:00:00Z`)) / 86_400_000)];

export function sessionLine(weekStart: string, w: DraftWorkout): string {
  const work = w.spec?.work;
  const main = work
    ? ` · ${work.reps}× ${work.min !== undefined ? `${work.min} min` : `${work.km} km`} @ ${work.zone}${work.recMin ? `, ${work.recMin} min easy between` : ""}`
    : "";
  return `${dayName(weekStart, w.date)}: ${w.sport} ${w.kind} ${Math.round((w.durationS ?? 0) / 60)} min${main} "${w.title}"`;
}

export function weekPrompt(p: {
  profile: AthleteProfile;
  goalLine: string;
  weekLine: string;
  targetsLine: string;
  calendar: string[];
  placed: DraftWorkout[];
  lastWeek: DraftWorkout[];
  lastWeekStart: string | null;
  draft: DraftWorkout[];
  weekStart: string;
  sports: Sport[];
  maxQuality: number;
  constraints: string;
  // While recovering from an injury: the longest a run may be, in minutes.
  injuryRunCapMin: number | null;
  violations: string[];
}): string {
  const kinds = p.sports.map((s) => `${s}: ${KINDS[s].join(", ")}`).join("; ");
  const parts = [
    `Athlete: ${JSON.stringify(p.profile)}`,
    `Goal: ${p.goalLine}`,
    p.weekLine,
    `Targets: ${p.targetsLine}`,
    `Calendar (most minutes per day; fixed sessions are added automatically, plan around them):\n${p.calendar.join("\n")}`,
    p.placed.length
      ? `Already in the week, written by the athlete (keep, do not repeat):\n${p.placed.map((w) => sessionLine(p.weekStart, w)).join("\n")}`
      : null,
    p.lastWeek.length && p.lastWeekStart
      ? `Last week:\n${p.lastWeek.map((w) => sessionLine(p.lastWeekStart!, w)).join("\n")}`
      : null,
    `Draft week (follows every rule):\n${p.draft.map((w) => sessionLine(p.weekStart, w)).join("\n")}`,
    `Rules:
- List every session you plan this week, except the fixed ones and the athlete's own.
- Stay within each day's minutes. Keep at least one rest day.
- Hit the goal sport's minutes within 85–110%; the long session at most 45% of them and at most 15 min longer than last week's.
- At most ${p.maxQuality} quality sessions (a "work" block). No hard runs on consecutive days; avoid quality or long runs the day after a hard fixed session.
- Only these sports and kinds: ${kinds}.
- work.zone is one of ${SPEC_ZONES.join(", ")} (E/M/T/I/R paces, Z1–Z5 heart-rate zones). Give work.min or work.km per repeat.
- Titles: short and in English, e.g. "Hills 8×1'".${p.injuryRunCapMin ? `\n- The athlete is recovering from an injury: no run longer than ${p.injuryRunCapMin} min, and keep the downhill low.` : ""}`,
    p.constraints ? `The athlete's notes: ${p.constraints}` : null,
    p.violations.length ? `Your previous answer broke these rules; fix them:\n- ${p.violations.join("\n- ")}` : null,
    `Answer with: {"sessions":[{"day":"Mon","sport":"running","kind":"easy","min":40,"title":"Easy run","why":"one sentence: why this session, this week"},{"day":"Thu","sport":"running","kind":"intervals","min":50,"work":{"reps":5,"min":3,"zone":"I","recMin":2},"title":"Intervals 5×3'"}],"note":"one sentence on the week's focus"}`,
  ];
  return parts.filter(Boolean).join("\n\n");
}

export function goalLine(
  goal: {
    name: string;
    sport: string;
    eventDate: string;
    distanceM: number | null;
    elevGainM: number | null;
    targetTimeS: number | null;
    priority: string;
  } | null,
  trail: boolean,
): string {
  if (!goal) return "General fitness, no event.";
  const sport = goal.sport === "multisport" ? "multisport" : SPORT_LABELS[goal.sport as Sport].toLowerCase();
  const bits = [
    goal.distanceM ? `${Number((goal.distanceM / 1000).toFixed(1))} km` : null,
    goal.elevGainM ? `+${Math.round(goal.elevGainM)} m` : null,
    trail ? "trail" : null,
    goal.targetTimeS ? `target ${formatDuration(goal.targetTimeS)}` : null,
  ].filter(Boolean);
  return `${goal.name}, ${sport}${bits.length ? ` (${bits.join(", ")})` : ""}, on ${goal.eventDate}, priority ${goal.priority}.`;
}

export function rationalePrompt(summary: string, language: string): string {
  return `${summary}\n\nIn 4 to 6 sentences, explain to the athlete how this plan is built and why: the phases, how volume and the long session grow, the quality sessions, the easier weeks and the taper. Mention their fixed commitments if any. Plain text, no lists, in ${language}.`;
}
