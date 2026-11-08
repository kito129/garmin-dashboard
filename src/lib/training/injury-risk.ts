import { addDays, daysBetween } from "../dates";
import { dailyLoads } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import { isEbike } from "./estimate";
import { zoneShares } from "./intensity";

// Signs that training is getting ahead of the body, from your own activities, and the limits to hold
// while recovering from an injury. Single-session spikes come first: in 5,205 recreational runners
// with Garmin watches, a run longer than the longest of the last 30 days predicted overuse injuries
// (about 1.6x the risk above +10%, about 2.3x when it more than doubled), while week-to-week changes
// did not (Frandsen et al., BJSM 2025). The rest are established load-management measures: acute to
// chronic load (Gabbett; Garmin's load ratio), monotony and strain (Foster), descent load (knee and
// iliotibial band), cadence and the pain monitoring model of tendon and knee rehab (Silbernagel).

export type RiskLevel = "ok" | "watch" | "high";
const LEVEL_ORDER: RiskLevel[] = ["ok", "watch", "high"];
const worst = (levels: RiskLevel[]): RiskLevel => levels.reduce((w, l) => (LEVEL_ORDER.indexOf(l) > LEVEL_ORDER.indexOf(w) ? l : w), "ok" as RiskLevel);

export type RiskActivity = {
  id: number;
  startLocal: string;
  sport: Sport;
  typeKey: string;
  distanceM: number | null;
  durationS: number | null;
  movingS: number | null;
  elevLossM: number | null;
  avgCadence: number | null;
  trainingLoad: number | null;
  zoneS?: number[] | null;
};

export type InjuryStatus = "active" | "returning" | "resolved";
export type RiskInjury = { id: number; area: string; side: "left" | "right" | "both" | null; kind: string; startDate: string; endDate: string | null; status: InjuryStatus };
export type PainEntry = { injuryId: number; date: string; during: number | null; nextMorning: number | null };

// Every limit in one place; the returning set holds tighter while an injury is not resolved.
export const LIMITS = {
  normal: { spikeWatch: 0.1, spikeHigh: 1, descentWatch: 1.5, descentHigh: 2.5 },
  returning: { spikeWatch: 0.05, spikeHigh: 0.1, descentWatch: 1.15, descentHigh: 1.5 },
  loadRatio: { low: 0.8, watch: 1.3, high: 1.5 },
  monotony: { watch: 1.5, high: 2 },
  cadenceDropWatch: 0.04,
  cadenceDropHigh: 0.08,
  hardShareWatch: 0.3,
  hardShareHigh: 0.5,
  pain: { ok: 2, acceptable: 4 },
} as const;

const isRun = (a: RiskActivity) => a.sport === "running";
const isMotor = (a: RiskActivity) => isEbike(a.typeKey);
const date = (a: RiskActivity) => a.startLocal.slice(0, 10);
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null;
};
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

// --- Single-run spike ---------------------------------------------------------------------------

export type Spike = { activityId: number; date: string; distanceM: number; longest30M: number | null; increase: number | null; level: RiskLevel };

// Each run against the longest run of the 30 days before it. The first run after a break of more
// than 30 days has nothing to be compared with.
export function runSpikes(activities: RiskActivity[], limits: { spikeWatch: number; spikeHigh: number } = LIMITS.normal): Spike[] {
  const runs = activities.filter((a) => isRun(a) && !isMotor(a) && a.distanceM).sort((a, b) => a.startLocal.localeCompare(b.startLocal));
  return runs.map((run) => {
    const d = date(run);
    const earlier = runs.filter((r) => r.id !== run.id && date(r) < d && date(r) >= addDays(d, -30)).map((r) => r.distanceM!);
    const longest = earlier.length ? Math.max(...earlier) : null;
    const increase = longest ? run.distanceM! / longest - 1 : null;
    const level: RiskLevel = increase === null || increase <= limits.spikeWatch ? "ok" : increase > limits.spikeHigh ? "high" : "watch";
    return { activityId: run.id, date: d, distanceM: run.distanceM!, longest30M: longest, increase, level };
  });
}

// How far the next run may go: the longest of the last 30 days plus the allowed increase.
export function nextRunLimit(activities: RiskActivity[], today: string, allowedIncrease: number): { longest30M: number | null; maxM: number | null } {
  const recent = activities.filter((a) => isRun(a) && !isMotor(a) && a.distanceM && date(a) <= today && date(a) > addDays(today, -30)).map((a) => a.distanceM!);
  const longest = recent.length ? Math.max(...recent) : null;
  return { longest30M: longest, maxM: longest ? longest * (1 + allowedIncrease) : null };
}

// --- Load ratio, monotony, descent, cadence, intensity -------------------------------------------

// Acute (last 7 days) against chronic (last 28 days, per week) load, for everything and for runs.
export function loadRatio(activities: RiskActivity[], today: string, only?: (a: RiskActivity) => boolean): { acute: number; chronicWeekly: number; ratio: number | null } {
  const rows = activities.filter((a) => (!only || only(a)) && date(a) <= today).map((a) => ({ startLocal: a.startLocal, trainingLoad: a.trainingLoad }));
  const byDay = dailyLoads(rows);
  const sum = (from: string) => [...byDay].filter(([d]) => d > from && d <= today).reduce((t, [, v]) => t + v, 0);
  const acute = sum(addDays(today, -7));
  const chronicWeekly = sum(addDays(today, -28)) / 4;
  return { acute, chronicWeekly, ratio: chronicWeekly > 0 ? acute / chronicWeekly : null };
}

// Foster's monotony: mean daily load over its spread in the last 7 days. High when every day is
// alike, with no easy days between the hard ones. Strain is the week's load times monotony.
export function monotony(activities: RiskActivity[], today: string): { monotony: number | null; strain: number | null } {
  const byDay = dailyLoads(activities.map((a) => ({ startLocal: a.startLocal, trainingLoad: a.trainingLoad })));
  const days = Array.from({ length: 7 }, (_, i) => byDay.get(addDays(today, -i)) ?? 0);
  const m = mean(days)!;
  const sd = Math.sqrt(days.reduce((t, v) => t + (v - m) ** 2, 0) / days.length);
  return sd > 0 && m > 0 ? { monotony: m / sd, strain: m * 7 * (m / sd) } : { monotony: null, strain: null };
}

// Metres run downhill in the last 7 days against the weekly average of the 4 weeks before: the load
// that the knee and the iliotibial band take.
export function descentLoad(activities: RiskActivity[], today: string, baselineWeeks = 4): { weekM: number; usualWeekM: number | null; ratio: number | null } {
  const runs = activities.filter((a) => isRun(a) && !isMotor(a) && a.elevLossM !== null && date(a) <= today);
  const between = (from: string, to: string) => runs.filter((a) => date(a) > from && date(a) <= to).reduce((t, a) => t + a.elevLossM!, 0);
  const weekM = between(addDays(today, -7), today);
  const before = between(addDays(today, -7 * (baselineWeeks + 1)), addDays(today, -7));
  const usual = before / baselineWeeks;
  return { weekM, usualWeekM: usual > 0 ? usual : null, ratio: usual > 0 ? weekM / usual : null };
}

// After a break the last weeks say little about what is usual: with fewer runs than this in the
// three weeks before the last one the ratios are inflated, so they only ask for care and the descent baseline widens.
const FEW_RUNS = 3;
const BREAK_BASELINE_WEEKS = 12;

// Running cadence of the last 14 days against the median of the 8 weeks before. A drop means longer
// strides and heavier landings, which load the knee more.
export function cadenceTrend(activities: RiskActivity[], today: string): { recent: number | null; usual: number | null; change: number | null } {
  const runs = activities.filter((a) => isRun(a) && !isMotor(a) && a.avgCadence && date(a) <= today);
  const recent = mean(runs.filter((a) => date(a) > addDays(today, -14)).map((a) => a.avgCadence!));
  const usual = median(runs.filter((a) => date(a) <= addDays(today, -14) && date(a) > addDays(today, -70)).map((a) => a.avgCadence!));
  return { recent, usual, change: recent !== null && usual ? recent / usual - 1 : null };
}

// Share of running time in heart-rate zones 4-5 over the last 14 days: easy runs done hard.
export function hardShare(activities: RiskActivity[], today: string): number | null {
  let hard = 0;
  let total = 0;
  for (const a of activities) {
    if (!isRun(a) || isMotor(a) || date(a) > today || date(a) <= addDays(today, -14)) continue;
    const shares = zoneShares(a.zoneS);
    const s = a.movingS ?? a.durationS ?? 0;
    if (!shares || !s) continue;
    hard += shares.high * s;
    total += s;
  }
  return total > 0 ? hard / total : null;
}

// --- Pain ---------------------------------------------------------------------------------------

// The pain monitoring model: up to 2/10 is fine, up to 4 can be trained through if it settles by the
// next morning, above that, or rising, load has to come down.
export function painLevel(entries: PainEntry[]): { level: RiskLevel; latest: PainEntry | null; message: string | null } {
  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  const latest = sorted[0] ?? null;
  if (!latest) return { level: "ok", latest: null, message: null };
  const worstNow = Math.max(latest.during ?? 0, latest.nextMorning ?? 0);
  const previous = sorted[1] ? Math.max(sorted[1].during ?? 0, sorted[1].nextMorning ?? 0) : null;
  if (worstNow > LIMITS.pain.acceptable || (worstNow > LIMITS.pain.ok && previous !== null && worstNow > previous)) {
    return { level: "high", latest, message: `Pain ${worstNow}/10 on ${latest.date}${previous !== null && worstNow > previous ? ", up from the time before" : ""}: hold the load or step back.` };
  }
  if (worstNow > LIMITS.pain.ok) return { level: "watch", latest, message: `Pain ${worstNow}/10 on ${latest.date}: acceptable if it settles by the next morning.` };
  return { level: "ok", latest, message: null };
}

// --- The report ---------------------------------------------------------------------------------

export type Signal = { code: string; label: string; value: string; level: RiskLevel; note?: string };

export type RiskReport = {
  level: RiskLevel;
  // Set while recovering: the limits are the tighter ones.
  injury: RiskInjury | null;
  signals: Signal[];
  // What the next run may be, and the descent to stay under this week.
  limits: { longest30M: number | null; maxNextRunM: number | null; maxWeekDescentM: number | null };
  spikes: Spike[];
};

const pct = (x: number) => `${x >= 0 ? "+" : ""}${Math.round(x * 100)}%`;
const km = (m: number) => `${(m / 1000).toFixed(1)} km`;

export function assessRisk(input: { activities: RiskActivity[]; injuries: RiskInjury[]; pain: PainEntry[]; today: string }): RiskReport {
  const { activities, today } = input;
  const injury = input.injuries.find((i) => i.status !== "resolved") ?? null;
  const limits = injury ? LIMITS.returning : LIMITS.normal;
  const signals: Signal[] = [];

  const spikes = runSpikes(activities, limits).filter((s) => s.date <= today);
  // The biggest jump of the last two weeks.
  const spike = spikes.filter((s) => s.date > addDays(today, -14)).sort((a, b) => (b.increase ?? 0) - (a.increase ?? 0))[0];
  if (spike && spike.increase !== null) {
    signals.push({
      code: "spike",
      label: "Longest run vs the last 30 days",
      value: `${km(spike.distanceM)} (${pct(spike.increase)} on ${km(spike.longest30M!)})`,
      level: spike.level,
      note: spike.level === "ok" ? undefined : "A run longer than any of the last 30 days is the strongest single predictor of overuse injury.",
    });
  }

  const all = loadRatio(activities, today);
  if (all.ratio !== null) {
    const level: RiskLevel = all.ratio > LIMITS.loadRatio.high ? "high" : all.ratio > LIMITS.loadRatio.watch ? "watch" : "ok";
    signals.push({ code: "load-ratio", label: "Acute to chronic load", value: all.ratio.toFixed(2), level, note: all.ratio < LIMITS.loadRatio.low ? "Well under your usual load: ramp up gradually." : undefined });
  }
  // Runs in the three weeks before the last one: what the chronic load is made of.
  const afterBreak = activities.filter((a) => isRun(a) && !isMotor(a) && date(a) <= addDays(today, -7) && date(a) > addDays(today, -28)).length < FEW_RUNS;
  const breakNote = "Few runs lately, so the ratio is inflated: build up gradually.";
  // Ratios after a break ask for care, not alarm.
  const cap = (level: RiskLevel): RiskLevel => (afterBreak && level === "high" ? "watch" : level);
  const runs = loadRatio(activities, today, isRun);
  if (runs.ratio !== null && runs.chronicWeekly > 0) {
    const level: RiskLevel = runs.ratio > LIMITS.loadRatio.high ? "high" : runs.ratio > LIMITS.loadRatio.watch ? "watch" : "ok";
    signals.push({ code: "run-load-ratio", label: "Acute to chronic load, running only", value: runs.ratio.toFixed(2), level: cap(level), note: afterBreak && level !== "ok" ? breakNote : undefined });
  }

  const mono = monotony(activities, today);
  if (mono.monotony !== null) {
    const level: RiskLevel = mono.monotony > LIMITS.monotony.high ? "high" : mono.monotony > LIMITS.monotony.watch ? "watch" : "ok";
    signals.push({ code: "monotony", label: "Monotony (no easy days)", value: mono.monotony.toFixed(1), level });
  }

  const descent = descentLoad(activities, today, afterBreak ? BREAK_BASELINE_WEEKS : 4);
  if (descent.ratio !== null) {
    const level: RiskLevel = descent.ratio > limits.descentHigh ? "high" : descent.ratio > limits.descentWatch ? "watch" : "ok";
    signals.push({ code: "descent", label: "Downhill running vs usual week", value: `${Math.round(descent.weekM)} m (${descent.ratio.toFixed(1)}x)`, level });
  }

  const cadence = cadenceTrend(activities, today);
  if (cadence.change !== null) {
    const drop = -cadence.change;
    const level: RiskLevel = drop > LIMITS.cadenceDropHigh ? "high" : drop > LIMITS.cadenceDropWatch ? "watch" : "ok";
    signals.push({ code: "cadence", label: "Cadence vs your usual", value: `${Math.round(cadence.recent!)} spm (${pct(cadence.change)})`, level });
  }

  const hard = hardShare(activities, today);
  if (hard !== null) {
    const level: RiskLevel = hard > LIMITS.hardShareHigh ? "high" : hard > LIMITS.hardShareWatch ? "watch" : "ok";
    signals.push({ code: "hard-share", label: "Running time in zones 4-5", value: `${Math.round(hard * 100)}%`, level, note: level === "ok" ? undefined : "Easy runs are being done hard." });
  }

  const pain = painLevel(injury ? input.pain.filter((p) => p.injuryId === injury.id) : input.pain);
  if (injury) signals.push({ code: "pain", label: "Pain", value: pain.latest ? `${Math.max(pain.latest.during ?? 0, pain.latest.nextMorning ?? 0)}/10 on ${pain.latest.date}` : "not logged", level: pain.level, note: pain.message ?? undefined });

  const allowed = injury ? LIMITS.returning.spikeHigh : LIMITS.normal.spikeWatch;
  const next = nextRunLimit(activities, today, allowed);
  return {
    level: worst(signals.map((s) => s.level)),
    injury,
    signals,
    limits: { longest30M: next.longest30M, maxNextRunM: next.maxM, maxWeekDescentM: descent.usualWeekM ? descent.usualWeekM * limits.descentWatch : null },
    spikes: spikes.slice(-12),
  };
}

// How long a run may be in a plan while recovering: 10% over the longest run of the last 30 days,
// and after a longer break than that a short run to start with. Minutes, as plans are written.
export const RETURN_RUN_MIN = 30;
export function runCapMinutes(activities: RiskActivity[], today: string): number {
  const recent = activities.filter((a) => isRun(a) && !isMotor(a) && a.durationS && date(a) <= today && date(a) > addDays(today, -30)).map((a) => a.durationS! / 60);
  return recent.length ? Math.round(Math.max(...recent) * (1 + LIMITS.returning.spikeHigh)) : RETURN_RUN_MIN;
}

// Days since the last run: after a long break the first runs are short whatever the 30 day rule says.
export function daysSinceRun(activities: RiskActivity[], today: string): number | null {
  const last = activities.filter((a) => isRun(a) && date(a) <= today).map(date).sort().at(-1);
  return last ? daysBetween(last, today) : null;
}
