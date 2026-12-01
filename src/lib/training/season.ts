import { addDays, daysBetween } from "../dates";
import { periodStart } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import type { FitnessSnapshot } from "./fitness";
import { modelFor, resolveParams } from "./plan-params";
import type { PlanInputs } from "../contract/plans";
import { buildSkeleton, type Carry, goalKind, type PlanGoal, type PlanSkeleton, type SkeletonWeek } from "./skeleton";

// A plan for the whole year. The races of the year set its phases and the next one is always the
// one a week is working toward: after a race comes a recovery, then the build for the following one
// starts from what is left of the form. Every week still has every sport of the plan: the sport of
// the race, the supporting ones, strength, mobility and the fixed commitments.

export type SeasonGoal = PlanGoal & { id: number | null };

// Weeks of easy running after a race, by priority. A "C" race is a training session: no segment of
// its own, it only leaves recovery.
const RECOVERY_WEEKS: Record<PlanGoal["priority"], number> = { A: 2, B: 1, C: 0 };
// Recovery weeks run at this share of the peak of the segment before.
const RECOVERY_LOAD = 0.55;
// The next build starts from this share of the previous peak.
const CARRY_SHARE = 0.65;

const segmentSport = (goal: SeasonGoal): Sport | null => (goal.sport === "multisport" ? null : goal.sport);

const peakOf = (weeks: SkeletonWeek[], pick: (w: SkeletonWeek) => number) =>
  Math.max(0, ...weeks.filter((w) => w.phase !== "taper" && !w.cutback).map(pick));

// The season's weeks, from `startDate` to a week after the last race. Goals before the start date
// or after `endDate` are left out. Races of priority C do not start a segment.
export function buildSeason({
  goals,
  startDate,
  endDate,
  inputs,
  fitness,
  carry: startCarry,
  injured = false,
}: {
  goals: SeasonGoal[];
  startDate: string;
  endDate?: string;
  inputs: PlanInputs;
  fitness: FitnessSnapshot;
  // Where the first week starts when the season continues a plan that is already running.
  carry?: Carry;
  // An injury not yet resolved: with the "auto" model the first race starts with the return model.
  injured?: boolean;
}): PlanSkeleton {
  const firstWeek = periodStart(startDate, "week");
  const races = goals
    .filter((g) => g.eventDate >= startDate && g.priority !== "C" && (!endDate || g.eventDate <= endDate))
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  if (!races.length) {
    const model = modelFor(inputs.model, { kind: "general", trail: false }, { injured });
    const params = resolveParams(model, inputs.params);
    return buildSkeleton({
      goal: null,
      startDate,
      endDate: endDate ?? addDays(startDate, 83),
      inputs,
      fitness,
      model,
      params,
    });
  }

  const weeks: SkeletonWeek[] = [];
  const warnings: string[] = [];
  let cursor = firstWeek;
  let carry: Carry | undefined = startCarry;
  let first: PlanSkeleton | null = null;

  for (const goal of races) {
    const { kind, trail } = goalKind(goal);
    // What each week of the segment works toward; a multisport race has no single sport.
    const weekGoal = {
      goalId: goal.id,
      name: goal.name,
      eventDate: goal.eventDate,
      kind,
      trail,
      sport: segmentSport(goal),
    };
    // Racing again within a week or two of the last race leaves no room for a segment.
    const segmentStart = cursor <= goal.eventDate ? cursor : periodStart(goal.eventDate, "week");
    const model = modelFor(inputs.model, { kind, trail }, { injured: injured && goal === races[0] });
    const params = resolveParams(model, inputs.params);
    const segment = buildSkeleton({
      goal,
      startDate: segmentStart,
      endDate: goal.eventDate,
      inputs,
      fitness,
      carry,
      model,
      params,
    });
    first ??= segment;
    warnings.push(...segment.warnings.map((w) => `${goal.name}: ${w}`));
    for (const w of segment.weeks) weeks.push({ ...w, goal: weekGoal });

    // A segment of only taper weeks (races close together) has no build: its biggest week stands in.
    const biggest = (pick: (w: SkeletonWeek) => number) =>
      peakOf(segment.weeks, pick) || Math.max(0, ...segment.weeks.map(pick));
    const peakMain = biggest((w) => w.targets.goalMin);
    const peakLong = biggest((w) => w.targets.longMin);
    carry = { mainMin: peakMain * CARRY_SHARE, longMin: peakLong * CARRY_SHARE };

    // Recovery after the race: easy weeks, no quality, a short long run.
    const raceWeek = periodStart(goal.eventDate, "week");
    const recovery = RECOVERY_WEEKS[goal.priority];
    const last = segment.weeks.at(-1)!;
    const next = races[races.indexOf(goal) + 1];
    let recoveryWeeks = 0;
    for (let r = 1; r <= recovery; r++) {
      const weekStart = addDays(raceWeek, r * 7);
      // The next race's own weeks come first when it is close: its race week is never a recovery.
      if (next && periodStart(next.eventDate, "week") <= weekStart) break;
      recoveryWeeks++;
      const strength = { sessions: Math.min(1, last.targets.strength.sessions), min: 30 };
      const support = Object.fromEntries(
        Object.entries(last.targets.support).map(([sport, min]) => [
          sport,
          Math.round(((min ?? 0) * RECOVERY_LOAD) / 5) * 5,
        ]),
      );
      const goalMin = Math.round((peakMain * RECOVERY_LOAD) / 5) * 5;
      weeks.push({
        ...last,
        index: 0,
        weekStart,
        phase: "base",
        cutback: true,
        raceWeek: false,
        recovery: true,
        gen: "pending",
        violations: undefined,
        targets: {
          ...last.targets,
          goalMin,
          longMin: peakLong >= 40 ? Math.round((peakLong * 0.4) / 5) * 5 : 0,
          longClimbM: null,
          quality: 0,
          strength,
          support,
          // The fixed commitments (padel) and the mobility do not shrink: only the rest does.
          totalMin:
            goalMin +
            strength.sessions * strength.min +
            last.targets.mobility.sessions * last.targets.mobility.min +
            Object.values(support).reduce((a, b) => a + b, 0) +
            last.targets.fixedMin,
        },
        goal: weekGoal,
      });
    }
    // The next segment starts after the recovery weeks that really fit.
    cursor = addDays(raceWeek, 7 * (1 + recoveryWeeks));
  }

  // One continuous week axis, with weeks of a later race not overlapping an earlier one.
  const seen = new Set<string>();
  const ordered = weeks
    .filter((w) => !seen.has(w.weekStart) && seen.add(w.weekStart))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
    .map((w, i) => ({ ...w, index: i + 1 }));

  const lead = first!;
  if (daysBetween(firstWeek, races[0].eventDate) < 7) warnings.push("The first race is within a week of the start.");
  return { kind: lead.kind, goalSport: lead.goalSport, trail: lead.trail, weeks: ordered, warnings };
}
