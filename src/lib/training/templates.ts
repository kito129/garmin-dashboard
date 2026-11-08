import { addDays, daysBetween } from "../dates";
import type { Sport } from "../metrics/sport";
import type { Intensity } from "./estimate";
import type { QualityStyle } from "./plan-params";
import type { PlanInputs } from "../contract/plans";
import type { GoalKind, PlanGoal, SkeletonWeek } from "./skeleton";
import type { DraftWorkout } from "./validate";
import type { WorkoutSpec } from "./workout";

// Builds a sensible week from the skeleton without any AI: it is the fallback when the model
// fails, the "Generate from template" option, and the draft the AI is asked to improve.

export type TemplateContext = {
  inputs: PlanInputs;
  goal: PlanGoal | null;
  kind: GoalKind;
  goalSport: Sport | null;
  trail: boolean;
  raceTimeS: number | null; // expected race duration
  // Sessions already in the week that stay (yours, edited or fixed): planned around, not repeated.
  placed?: DraftWorkout[];
  // While recovering from an injury: the longest a run may be, in minutes.
  injuryRunCapMin?: number | null;
  // The kind of hard session the training model asks for (plan-params.ts).
  qualityStyle?: QualityStyle;
};

type Day = { index: number; date: string; available: number; used: number; hard: boolean; workouts: DraftWorkout[] };

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);
const MIN_EASY = 20;
// Minutes a structured session keeps around its main set, to warm up and cool down.
const WARM_COOL_MIN = 15;

function quality(
  phase: SkeletonWeek["phase"],
  n: number,
  ctx: TemplateContext,
  goalMin: number,
  raceWeek: boolean,
): { title: string; spec: Omit<WorkoutSpec, "sport" | "min"> & { min?: number } } {
  const minutes = round5(Math.min(65, Math.max(30, goalMin * 0.3)));
  const iMax = Math.max(12, goalMin * 0.08);
  const tMax = Math.max(20, goalMin * 0.1);
  const cycling = ctx.goalSport === "cycling";
  if (cycling) {
    const reps = phase === "base" ? 2 : 3;
    const each = phase === "taper" ? 6 : phase === "base" ? 10 : 15;
    return {
      title: `Threshold ${reps}×${each}'`,
      spec: {
        kind: "threshold",
        min: minutes,
        work: { reps, min: each, zone: phase === "peak" ? "Z4" : "Z3", recMin: 4 },
      },
    };
  }
  if (phase === "taper" || raceWeek)
    return {
      title: "Sharpener 4×2'",
      spec: {
        kind: "intervals",
        min: Math.min(minutes, 40),
        work: { reps: 4, min: 2, zone: ctx.trail ? "Z4" : "T", recMin: 2 },
      },
    };
  // The training model's kind of hard session, outside the base phase's short hills.
  const style = ctx.qualityStyle ?? "mixed";
  if (style === "threshold") {
    // Sub-threshold: several controlled efforts just under the second threshold, never a race.
    const reps = phase === "base" ? 4 : 5;
    // Work and recoveries, plus 15 minutes to warm up and cool down.
    const fits = round5(reps * 6 + (reps - 1) + 15);
    return {
      title: `Sub-threshold ${reps}×6'`,
      spec: {
        kind: "threshold",
        min: Math.max(minutes, fits),
        work: { reps, min: 6, zone: ctx.trail ? "Z3" : "T", recMin: 1 },
      },
    };
  }
  if (style === "hills") {
    const each = phase === "base" ? 1 : 2;
    return {
      title: `Hills 8×${each}'`,
      spec: { kind: "hills", min: minutes, work: { reps: 8, min: each, zone: "hills", recMin: 2 } },
    };
  }
  if (style === "intervals" && phase !== "base") {
    const reps = Math.max(4, Math.min(6, Math.floor(iMax / 3)));
    return {
      title: `Intervals ${reps}×3'`,
      spec: { kind: "intervals", min: minutes, work: { reps, min: 3, zone: "I", recMin: 3 } },
    };
  }
  if (phase === "base")
    return {
      title: ctx.trail ? "Hills 8×1'" : "Hills 6×1'",
      spec: { kind: "hills", min: minutes, work: { reps: ctx.trail ? 8 : 6, min: 1, zone: "hills", recMin: 2 } },
    };
  // Build and peak: one threshold session and one faster or hill session.
  if (n === 0) {
    const each = Math.min(10, Math.floor(tMax / 3));
    if (ctx.kind === "marathon" && phase === "peak" && !ctx.trail)
      return {
        title: "Marathon pace 2×15'",
        spec: { kind: "tempo", min: minutes + 10, work: { reps: 2, min: 15, zone: "M", recMin: 3 } },
      };
    return {
      title: `Threshold 3×${each}'`,
      spec: { kind: "threshold", min: minutes, work: { reps: 3, min: each, zone: ctx.trail ? "Z4" : "T", recMin: 2 } },
    };
  }
  if (ctx.trail)
    return {
      title: "Hills 8×2'",
      spec: { kind: "hills", min: minutes, work: { reps: 8, min: 2, zone: "hills", recMin: 2 } },
    };
  const reps = Math.max(3, Math.min(6, Math.floor(iMax / 3)));
  return {
    title: `Intervals ${reps}×3'`,
    spec: { kind: "intervals", min: minutes, work: { reps, min: 3, zone: "I", recMin: 2 } },
  };
}

export function templateWeek(week: SkeletonWeek, ctx: TemplateContext): DraftWorkout[] {
  const { inputs, goal, goalSport } = ctx;
  const t = week.targets;
  const raceDate = goal && week.raceWeek ? goal.eventDate : null;
  const days: Day[] = inputs.availability.map((available, index) => ({
    index,
    date: addDays(week.weekStart, index),
    available,
    used: 0,
    hard: false,
    workouts: [],
  }));
  const open = (d: Day) => d.available > 0 && (!raceDate || d.date < raceDate);
  const add = (d: Day, w: Omit<DraftWorkout, "date">, hard = false) => {
    d.workouts.push({ ...w, date: d.date });
    d.used += (w.durationS ?? 0) / 60;
    d.hard ||= hard;
  };
  const near = (d: Day) => days.filter((x) => Math.abs(x.index - d.index) === 1);
  const free = (d: Day) => d.available - d.used;

  const placed = ctx.placed ?? [];
  for (const p of placed) {
    const d = days[daysBetween(week.weekStart, p.date)];
    if (!d) continue;
    d.workouts.push(p);
    d.used += (p.durationS ?? 0) / 60;
    d.hard ||= p.intensity === "high" || p.kind === "long" || p.kind === "race";
  }

  // Commitments first, then the race.
  for (const f of inputs.fixed) {
    const d = days[f.day];
    if (raceDate && d.date > raceDate) continue;
    if (placed.some((p) => p.fixed && p.date === d.date && p.sport === f.sport)) continue;
    add(
      d,
      { sport: f.sport, kind: f.kind, title: f.title, durationS: f.minutes * 60, intensity: f.intensity, fixed: true },
      f.intensity === "high",
    );
  }
  if (raceDate && goalSport && !placed.some((p) => p.kind === "race")) {
    const d = days[daysBetween(week.weekStart, raceDate)];
    const raceMin = Math.round((ctx.raceTimeS ?? 3600) / 60);
    d.workouts.push({
      date: d.date,
      sport: goalSport,
      kind: "race",
      title: goal!.name,
      durationS: raceMin * 60,
      intensity: "high",
      fixed: false,
      spec: { sport: goalSport, kind: "race", min: Math.min(600, raceMin) },
    });
    d.hard = true;
  }

  // A rest day: the first open day after the long-run day without a commitment, and, when there is
  // one, not a day you usually train on (the track days, the pool days).
  const usual = new Set([
    ...(inputs.preferences?.qualityDays ?? []),
    ...Object.values(inputs.preferences?.supportDays ?? {}).flat(),
  ]);
  const afterLong = [1, 2, 3, 4, 5, 6]
    .map((k) => days[(inputs.longDay + k) % 7])
    .filter((d) => open(d) && !d.workouts.length);
  const restDay = afterLong.find((d) => !usual.has(d.index)) ?? afterLong[0];

  const pickDay = (prefer: (d: Day) => number, need: number) =>
    days
      .filter((d) => open(d) && d !== restDay && free(d) >= need && !d.workouts.some((w) => w.sport === goalSport))
      .sort((a, b) => prefer(b) - prefer(a))[0];

  if (goalSport) {
    let left =
      t.goalMin -
      placed
        .filter((p) => p.sport === goalSport && p.kind !== "race")
        .reduce((sum, p) => sum + (p.durationS ?? 0) / 60, 0);
    const minutes = (m: number) => Math.min(m, left);

    if (t.longMin > 0 && !placed.some((p) => p.sport === goalSport && p.kind === "long")) {
      const target = days[inputs.longDay];
      const d =
        open(target) && target !== restDay && free(target) >= t.longMin
          ? target
          : pickDay((x) => x.available - (x.hard ? 100 : 0), t.longMin);
      if (d) {
        const min = round5(minutes(t.longMin));
        // In race week the "long" session is just the week's longest easy outing.
        const kind = week.raceWeek ? "easy" : "long";
        const title = week.raceWeek
          ? goalSport === "running"
            ? "Easy run"
            : "Easy ride"
          : goalSport === "running"
            ? "Long run"
            : "Long ride";
        const description = t.longClimbM
          ? `On trails, with about ${t.longClimbM} m of climbing. Run the climbs at an easy effort.`
          : null;
        add(
          d,
          {
            sport: goalSport,
            kind,
            title,
            description,
            durationS: min * 60,
            intensity: "low",
            fixed: false,
            spec: { sport: goalSport, kind, min },
          },
          !week.raceWeek,
        );
        left -= min;
      }
    }

    // Quality sessions already in the week (yours or edited) count toward the target.
    const placedQuality = placed.filter((p) => p.sport === goalSport && p.spec?.work).length;
    for (let n = placedQuality; n < t.quality; n++) {
      const q = quality(week.phase, n, ctx, t.goalMin, week.raceWeek);
      const min = round5(Math.min(q.spec.min ?? 50, Math.max(30, left)));
      // A session cut short keeps fewer repeats rather than losing its warm-up and cool-down.
      const work = q.spec.work;
      if (work?.min) {
        const each = work.min + (work.recMin ?? 0);
        const reps = Math.max(2, Math.min(work.reps, Math.floor((min - WARM_COOL_MIN + (work.recMin ?? 0)) / each)));
        if (reps < work.reps) {
          q.spec.work = { ...work, reps };
          q.title = q.title.replace(`${work.reps}×`, `${reps}×`);
        }
      }
      // Away from other hard days, and not the day after a hard commitment such as padel.
      // Quality goes on the days you usually do it (the track days) when they are free and fit.
      const qualityDays = inputs.preferences?.qualityDays ?? [];
      const d = pickDay(
        (x) =>
          (near(x).some((y) => y.hard) ? -50 : 0) +
          (x.index > 0 && days[x.index - 1].hard ? -20 : 0) +
          (raceDate && daysBetween(x.date, raceDate) < 3 ? -100 : 0) -
          x.used +
          (qualityDays.includes(x.index) ? 30 : 0),
        min,
      );
      const hardRunNextDoor =
        d &&
        near(d).some((y) =>
          y.workouts.some(
            (w) => w.sport === goalSport && (w.kind === "long" || w.kind === "race" || w.intensity === "high"),
          ),
        );
      if (!d || left < 25 || hardRunNextDoor) continue;
      const track =
        inputs.preferences?.qualityPlace && qualityDays.includes(d.index) && q.spec.kind !== "hills"
          ? `At your usual track: ${inputs.preferences.qualityPlace}.`
          : null;
      add(
        d,
        {
          sport: goalSport,
          kind: q.spec.kind,
          title: q.title,
          description: track,
          durationS: min * 60,
          intensity: "high",
          fixed: false,
          spec: { ...q.spec, sport: goalSport, min },
        },
        true,
      );
      left -= min;
    }

    // The day before a race gets at most a short shake-out.
    const eve = raceDate ? days.find((d) => d.date === addDays(raceDate, -1)) : undefined;
    if (eve && open(eve) && !eve.workouts.some((w) => w.sport === goalSport) && left >= 15) {
      add(eve, {
        sport: goalSport,
        kind: "easy",
        title: "Shake-out with strides",
        durationS: 20 * 60,
        intensity: "low",
        fixed: false,
        spec: { sport: goalSport, kind: "easy", min: 20 },
      });
      left -= 20;
    }

    // Easy sessions share what is left, at least 20 minutes each.
    const easyDays = days.filter(
      (d) =>
        open(d) && d !== restDay && d !== eve && !d.workouts.some((w) => w.sport === goalSport) && free(d) >= MIN_EASY,
    );
    const count = Math.min(easyDays.length, Math.floor(left / MIN_EASY), Math.max(1, Math.round(left / 45)));
    const chosen = easyDays
      .sort(
        (a, b) =>
          Number(days[(a.index + 6) % 7].hard) - Number(days[(b.index + 6) % 7].hard) || b.available - a.available,
      )
      .slice(0, count);
    chosen.sort((a, b) => a.index - b.index);
    chosen.forEach((d, i) => {
      const min = round5(Math.min(free(d), i === chosen.length - 1 ? left : left / (chosen.length - i)));
      if (min < MIN_EASY) return;
      add(d, {
        sport: goalSport,
        kind: "easy",
        title: goalSport === "running" ? "Easy run" : "Easy ride",
        durationS: min * 60,
        intensity: "low",
        fixed: false,
        spec: { sport: goalSport, kind: "easy", min },
      });
      left -= min;
    });

    // Too little left for another easy session: lengthen the warm-up of a quality session instead.
    if (left >= 5) {
      const host = days
        .flatMap((d) => d.workouts.map((w) => ({ d, w })))
        .find(({ d, w }) => w.sport === goalSport && w.spec?.work && free(d) >= left);
      if (host?.w.spec) {
        const min = round5(host.w.spec.min + left);
        host.d.used += min - host.w.spec.min;
        host.w.spec = { ...host.w.spec, min };
        host.w.durationS = min * 60;
      }
    }
  }

  // Supporting sports on days without the goal sport where possible.
  for (const s of inputs.support) {
    const total = t.support[s.sport] ?? 0;
    if (total < 20) continue;
    const each = round5(total / s.sessionsPerWeek);
    const preferred = inputs.preferences?.supportDays[s.sport] ?? [];
    for (let n = 0; n < s.sessionsPerWeek; n++) {
      const d = days
        .filter(
          (x) =>
            open(x) &&
            x !== restDay &&
            (!raceDate || x.date < addDays(raceDate, -1)) &&
            free(x) >= each &&
            !x.workouts.some((w) => w.sport === s.sport),
        )
        // The days you usually do it come first (the pool days, the mountain day).
        .sort(
          (a, b) =>
            Number(preferred.includes(b.index)) - Number(preferred.includes(a.index)) ||
            Number(a.workouts.length > 0) - Number(b.workouts.length > 0) ||
            Number(a.hard) - Number(b.hard) ||
            free(b) - free(a),
        )[0];
      if (!d) break;
      const place = inputs.preferences?.supportPlace[s.sport];
      add(d, {
        sport: s.sport,
        kind: s.sport === "other" ? "cross" : "easy",
        title:
          s.sport === "cycling"
            ? "Easy ride"
            : s.sport === "swimming"
              ? "Easy swim"
              : s.sport === "hiking"
                ? "Hike"
                : "Cross-training",
        description: place ? `Usually at ${place}.` : null,
        durationS: each * 60,
        intensity: "low",
        fixed: false,
        spec: { sport: s.sport, kind: s.sport === "other" ? "cross" : "easy", min: each },
      });
    }
  }

  // Strength on hard days (keep easy days easy), never in the last three days before a race.
  const strengthDays = days
    .filter(
      (d) =>
        open(d) &&
        d !== restDay &&
        free(d) >= t.strength.min &&
        !d.workouts.some((w) => w.sport === "strength") &&
        (!raceDate || daysBetween(d.date, raceDate) > 3),
    )
    .sort((a, b) => Number(b.hard) - Number(a.hard) || free(b) - free(a));
  for (const d of strengthDays.slice(0, t.strength.sessions)) {
    const description = ctx.trail
      ? "Include eccentric work for the descents: step-downs, slow lunges, single-leg squats."
      : null;
    add(d, {
      sport: "strength",
      kind: "strength",
      title: "Strength",
      description,
      durationS: t.strength.min * 60,
      intensity: "moderate" as Intensity,
      fixed: false,
      spec: { sport: "strength", kind: "strength", min: t.strength.min },
    });
  }

  // Mobility on easy days, the rest day included (20 easy minutes keep it a rest day).
  const mobilityDays = days
    .filter((d) => d.available > 0 && !d.hard && free(d) >= t.mobility.min && (!raceDate || d.date <= raceDate))
    .sort((a, b) => a.workouts.length - b.workouts.length);
  for (const d of mobilityDays.slice(0, t.mobility.sessions)) {
    add(d, {
      sport: "mindbody",
      kind: "mobility",
      title: "Mobility",
      durationS: t.mobility.min * 60,
      intensity: "low",
      fixed: false,
      spec: { sport: "mindbody", kind: "mobility", min: t.mobility.min },
    });
  }

  const drafts = days.flatMap((d) => d.workouts).filter((w) => !placed.includes(w));
  const cap = ctx.injuryRunCapMin ? ctx.injuryRunCapMin * 60 : null;
  // Recovering: no run beyond the cap, however long the phase would have it.
  return cap
    ? drafts.map((w) =>
        w.sport === "running" && w.kind !== "race" && !w.fixed && (w.durationS ?? 0) > cap
          ? { ...w, durationS: cap, steps: null, spec: w.spec ? { ...w.spec, min: Math.round(cap / 60) } : w.spec }
          : w,
      )
    : drafts;
}
