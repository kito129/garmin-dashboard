import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { addDays, daysBetween } from "../dates";
import type { Db } from "../db";
import { periodStart, volumeByPeriod, type VolumeMetric } from "../metrics/load";
import { SPORT_LABELS, SPORTS } from "../metrics/sport";
import { formatDuration } from "../metrics/units";
import { listActivities, SEARCH_SORTS, searchActivities } from "../queries/activities";
import { getActivityDetail } from "../queries/activity-detail";
import { currentFitness } from "../queries/fitness";
import type { HealthDay } from "../contract/health";
import { healthRange } from "../queries/health";
import { planWeek } from "../queries/planning";
import { getActivePlan, getGoal } from "../queries/plans";
import { createProposal, describeChanges, unknownWorkouts } from "../queries/proposals";
import { proposalChanges } from "../training/proposals";
import { weekForReview } from "../training/review";
import type { PlanSkeleton } from "../training/skeleton";
import { describeSteps } from "../training/workout";
import { buildActivityContext, summarizeActivity } from "./context/activity";
import { athleteProfile } from "./profile";

// Tools the coach can call in the chat. They only read: changes to a training plan come back as
// proposals the athlete applies. Every output is compact, because local models have small contexts.

export type ToolContext = { db: Db; today: string; threadId?: string };

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const round = (v: number | null | undefined, digits = 0) =>
  typeof v === "number" && Number.isFinite(v) ? Number(v.toFixed(digits)) : undefined;
const MAX_PERIODS = 26;
const DAILY_HEALTH_DAYS = 21;

function activityContext(id: number, db: Db) {
  const detail = getActivityDetail(id, db);
  return detail ? buildActivityContext(detail, { all: listActivities(db), db }) : null;
}

function healthRow(d: HealthDay) {
  return {
    date: d.date,
    sleepScore: round(d.sleepScore),
    sleepH: d.sleepSeconds ? round(d.sleepSeconds / 3600, 1) : undefined,
    hrvMs: round(d.hrvLastNight),
    hrvStatus: d.hrvStatus?.toLowerCase() ?? undefined,
    restingHr: round(d.restingHr),
    bodyBatteryMax: round(d.bodyBatteryMax),
    stressAvg: round(d.stressAvg),
    steps: round(d.steps),
  };
}

function weeklyHealth(days: HealthDay[]) {
  const weeks = new Map<string, HealthDay[]>();
  for (const d of days) weeks.set(periodStart(d.date, "week"), [...(weeks.get(periodStart(d.date, "week")) ?? []), d]);
  const avg = (list: HealthDay[], f: (d: HealthDay) => number | null, digits = 0) => {
    const v = list.map(f).filter((x): x is number => x !== null);
    return v.length ? round(v.reduce((a, b) => a + b, 0) / v.length, digits) : undefined;
  };
  return [...weeks].map(([week, list]) => ({
    week,
    sleepScore: avg(list, (d) => d.sleepScore),
    sleepH: avg(list, (d) => (d.sleepSeconds ? d.sleepSeconds / 3600 : null), 1),
    hrvMs: avg(list, (d) => d.hrvLastNight),
    restingHr: avg(list, (d) => d.restingHr),
    stressAvg: avg(list, (d) => d.stressAvg),
  }));
}

const NO_PLAN = { error: "The athlete has no active training plan. They can create one on the Plan page." };

export function coachTools({ db, today, threadId }: ToolContext) {
  return {
    findActivities: tool({
      description:
        "Search the athlete's activities. Filter by sport, date range, text (name, place or note) or races; sort by date (newest first), distance, duration, load or elevation. Returns one line per activity with its id.",
      inputSchema: z.object({
        sport: z
          .enum(SPORTS)
          .optional()
          .describe("running, cycling, hiking, racket (padel), swimming, strength, mindbody (yoga), other"),
        from: DATE.optional(),
        to: DATE.optional(),
        text: z.string().max(60).optional(),
        raceOnly: z.boolean().optional(),
        sortBy: z.enum(SEARCH_SORTS).optional(),
        limit: z.number().int().min(1).max(30).optional(),
      }),
      execute: async (input) => {
        const { total, rows } = searchActivities({ ...input, limit: input.limit ?? 15 }, db);
        return { total, shown: rows.length, activities: rows.map(summarizeActivity) };
      },
    }),

    getActivity: tool({
      description:
        "Full detail of one activity by id: summary, per-km splits, laps, heart-rate zones, best efforts, the athlete's note, earlier similar sessions, the previous week, training load and the night's recovery.",
      inputSchema: z.object({ id: z.number().int() }),
      execute: async ({ id }) => activityContext(id, db) ?? { error: `No activity with id ${id}` },
    }),

    compareActivities: tool({
      description: "Compare 2 or 3 activities by id side by side (summary, zones, best efforts, load and recovery).",
      inputSchema: z.object({ ids: z.array(z.number().int()).min(2).max(3) }),
      execute: async ({ ids }) => ({
        activities: ids.map((id) => {
          const ctx = activityContext(id, db);
          if (!ctx) return { id, error: "not found" };
          const short = (ctx.splits?.rows.length ?? 0) <= 15;
          return {
            id,
            ...ctx.activity,
            hrZones: ctx.hrZones,
            bestEfforts: ctx.bestEfforts,
            splits: short ? ctx.splits : undefined,
            trainingLoad: ctx.trainingLoad,
            recovery: ctx.recovery,
          };
        }),
      }),
    }),

    getTrainingLoad: tool({
      description:
        "Training volume and load per week or month (hours, km, sessions, Garmin training load, hours per sport) plus current fitness (CTL), fatigue (ATL) and form (TSB). Defaults to the last 12 weeks.",
      inputSchema: z.object({
        period: z.enum(["week", "month"]).optional(),
        from: DATE.optional(),
        to: DATE.optional(),
      }),
      execute: async ({ period = "week", from, to = today }) => {
        let start = from ?? addDays(to, -83);
        const maxDays = period === "week" ? MAX_PERIODS * 7 : MAX_PERIODS * 31;
        if (daysBetween(start, to) > maxDays) start = addDays(to, -maxDays);
        const all = listActivities(db);
        const metric = (m: VolumeMetric) => volumeByPeriod(all, period, m, start, to);
        const [time, distance, sessions, load] = [metric("time"), metric("distance"), metric("count"), metric("load")];
        const total = (m: { bySport: Map<string, number[]> }, i: number) =>
          [...m.bySport.values()].reduce((s, v) => s + v[i], 0);
        const fitness = currentFitness(to, db).load;
        return {
          period,
          periods: time.periods.map((p, i) => ({
            start: p,
            hours: round(total(time, i), 1),
            km: round(total(distance, i)),
            sessions: total(sessions, i),
            load: round(total(load, i)),
            hoursBySport: Object.fromEntries(
              [...time.bySport]
                .filter(([, v]) => v[i] > 0.05)
                .map(([sport, v]) => [SPORT_LABELS[sport as keyof typeof SPORT_LABELS], round(v[i], 1)]),
            ),
          })),
          now: fitness && {
            fitnessCtl: round(fitness.ctl),
            fatigueAtl: round(fitness.atl),
            formTsb: round(fitness.tsb),
            acuteChronicRatio: round(fitness.ratio, 2),
          },
        };
      },
    }),

    getHealth: tool({
      description:
        "Recovery and wellness data: sleep score and hours, overnight HRV and its status, resting heart rate, Body Battery, stress, steps. Daily up to 21 days, weekly averages beyond. Defaults to the last 14 days.",
      inputSchema: z.object({ from: DATE.optional(), to: DATE.optional() }),
      execute: async ({ from, to = today }) => {
        const start = from ?? addDays(to, -13);
        const days = healthRange(start, to, db);
        return days.length <= DAILY_HEALTH_DAYS
          ? { days: days.length, daily: days.map(healthRow) }
          : { days: days.length, weekly: weeklyHealth(days) };
      },
    }),

    getFitness: tool({
      description:
        "Current fitness: running VDOT with race predictions and training paces, heart-rate zones, weekly hours per sport over the last 8 weeks, CTL/ATL/TSB, HRV and resting heart rate trends, days since the last run.",
      inputSchema: z.object({}),
      execute: async () => {
        const s = currentFitness(today, db);
        return {
          athlete: athleteProfile(s),
          racePredictions: Object.fromEntries(s.predictions.map((p) => [p.label, formatDuration(p.timeS)])),
          load: s.load && {
            fitnessCtl: round(s.load.ctl),
            fatigueAtl: round(s.load.atl),
            formTsb: round(s.load.tsb),
            acuteChronicRatio: round(s.load.ratio, 2),
          },
          hrv: s.hrv && {
            status: s.hrv.status?.toLowerCase(),
            avg7Ms: round(s.hrv.avg7Ms),
            baselineMs: s.hrv.baselineLow ? `${s.hrv.baselineLow}-${s.hrv.baselineHigh}` : undefined,
          },
          restingHr: s.restingHr && { avg7: round(s.restingHr.avg7), avg28: round(s.restingHr.avg28) },
          daysSinceLastRun: s.daysSinceLastRun,
        };
      },
    }),

    getPlanWeek: tool({
      description:
        "One week (Monday to Sunday, default this week) of the athlete's active training plan: each planned workout with its id, date, sport, type, minutes, structure, whether it was done (or stood in for by another sport) and how well (execution % with notes), unplanned activities with their training load (one with countsTowardWeekOf belongs to that other week and is not in this week's load), and the week's adherence, execution, volume and load completion. Use the ids to propose changes.",
      inputSchema: z.object({ weekStart: DATE.optional().describe("any date in the week") }),
      execute: async ({ weekStart }) => {
        const plan = getActivePlan(db);
        if (!plan) return NO_PLAN;
        const week = planWeek(plan.id, weekStart ?? today, today, db);
        const skeletonWeek = (plan.skeleton as PlanSkeleton | null)?.weeks.find((w) => w.weekStart === week.weekStart);
        const goal = plan.goalId ? getGoal(plan.goalId, db) : null;
        return {
          plan: plan.name,
          goal: goal ? `${goal.name} on ${goal.eventDate}` : undefined,
          week: skeletonWeek
            ? `${skeletonWeek.index} of ${(plan.skeleton as PlanSkeleton).weeks.length}, ${skeletonWeek.phase}${skeletonWeek.cutback ? " (easier)" : ""}`
            : undefined,
          ...weekForReview(week),
          structure: Object.fromEntries(
            week.days.flatMap((d) =>
              d.workouts.filter((w) => w.steps?.length).map((w) => [w.id, describeSteps(w.steps!)]),
            ),
          ),
        };
      },
    }),

    proposePlanChanges: tool({
      description:
        "Suggest changes to the athlete's active plan: move, update, skip, add or swap workouts (by id from getPlanWeek). Nothing changes until the athlete applies the proposal in the app, so tell them it is waiting for them. Never change fixed commitments or past workouts.",
      inputSchema: z.object({
        summary: z.string().trim().min(1).max(300).describe("why, in one or two sentences"),
        changes: proposalChanges,
      }),
      execute: async ({ summary, changes }) => {
        const plan = getActivePlan(db);
        if (!plan) return NO_PLAN;
        const unknown = unknownWorkouts(plan.id, changes, db);
        if (unknown.length)
          return {
            error: `These workout ids are not in the plan: ${unknown.join(", ")}. Call getPlanWeek for the right ids.`,
          };
        const proposal = createProposal(
          { planId: plan.id, origin: "chat", summary, changes, threadId: threadId ?? null },
          db,
        );
        return {
          proposalId: proposal.id,
          summary,
          changes: describeChanges(changes, db),
          status: "waiting for the athlete to apply or dismiss it",
        };
      },
    }),
  } satisfies ToolSet;
}

export type CoachTools = ReturnType<typeof coachTools>;
