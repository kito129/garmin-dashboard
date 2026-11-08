import { and, desc, eq } from "drizzle-orm";
import { format } from "date-fns";
import { todayLocal } from "../dates";
import { getDb, type Db } from "../db";
import { type PlanProposalRow, planProposals, plannedWorkouts } from "../db/schema";
import { DEFAULT_INTENSITY, expandSpec, type WorkoutSpec } from "../training/workout";
import { MODEL_LABEL } from "../training/plan-params";
import { type ProposalOp, workoutIdsOf } from "../training/proposals";
import type { WorkoutRationale } from "../training/rationale";
import { currentFitness } from "./fitness";
import { planZones, retunePlan } from "./plan-builder";
import { getPlan, getWorkout, listWorkouts, type PlannedWorkout, touchPlan } from "./plans";

export type Proposal = Omit<PlanProposalRow, "changes"> & { changes: ProposalOp[] };
export type ProposalView = Proposal & { lines: string[] };

const toProposal = (row: PlanProposalRow): Proposal => ({ ...row, changes: row.changes as ProposalOp[] });
const day = (date: string) => format(new Date(`${date}T12:00:00`), "EEE d MMM");
const minutes = (w: PlannedWorkout) => `${Math.round((w.durationS ?? 0) / 60)} min`;

export function createProposal(
  input: {
    planId: number;
    origin: Proposal["origin"];
    summary: string;
    changes: ProposalOp[];
    weekStart?: string | null;
    threadId?: string | null;
  },
  db: Db = getDb(),
): Proposal {
  const plan = getPlan(input.planId, db)!;
  const row = db
    .insert(planProposals)
    .values({
      ...input,
      weekStart: input.weekStart ?? null,
      threadId: input.threadId ?? null,
      baseRevision: plan.revision,
      createdAt: Date.now(),
    })
    .returning()
    .get();
  return toProposal(row);
}

export function getProposal(id: number, db: Db = getDb()): Proposal | null {
  const row = db.select().from(planProposals).where(eq(planProposals.id, id)).get();
  return row ? toProposal(row) : null;
}

export function listProposals(
  planId: number,
  status: Proposal["status"] | null = "pending",
  db: Db = getDb(),
): Proposal[] {
  return db
    .select()
    .from(planProposals)
    .where(and(eq(planProposals.planId, planId), status ? eq(planProposals.status, status) : undefined))
    .orderBy(desc(planProposals.createdAt))
    .all()
    .map(toProposal);
}

// Each change in words, before and after, as the athlete will see it.
export function describeChanges(changes: ProposalOp[], db: Db = getDb()): string[] {
  const name = (id: number) => {
    const w = getWorkout(id, db);
    return w ? `${day(w.date)}: ${w.title} (${minutes(w)})` : `workout ${id} (no longer in the plan)`;
  };
  return changes.map((c) => {
    switch (c.op) {
      case "move":
        return `Move ${name(c.workoutId)} → ${day(c.toDate)}`;
      case "skip":
        return `Skip ${name(c.workoutId)}`;
      case "swap":
        return `Swap ${name(c.a)} ↔ ${name(c.b)}`;
      case "add":
        return `Add ${day(c.date)}: ${c.title} (${c.min} min${c.work ? `, ${c.work.reps}× ${c.work.min ?? c.work.km}${c.work.min ? " min" : " km"} @ ${c.work.zone}` : ""})`;
      case "setParams": {
        const params = Object.entries(c.params ?? {}).map(([k, v]) => `${k} ${v}`);
        return `From ${day(c.fromDate)}: ${[c.model && `${MODEL_LABEL[c.model]} model`, ...params].filter(Boolean).join(", ") || "same model"}`;
      }
      case "update": {
        const parts = [
          c.title && `“${c.title}”`,
          c.min && `${c.min} min`,
          c.kind,
          c.intensity && `${c.intensity} intensity`,
          c.work && `${c.work.reps}× @ ${c.work.zone}`,
        ].filter(Boolean);
        return `Change ${name(c.workoutId)} → ${parts.join(", ") || "as described"}`;
      }
    }
  });
}

export function proposalView(p: Proposal, db: Db = getDb()): ProposalView {
  return { ...p, lines: describeChanges(p.changes, db) };
}

export type ApplyResult = { applied: number; skipped: { change: string; reason: string }[] };

// Applies a proposal in one transaction. Every change is checked again against the plan as it is
// now (the plan may have changed since): the workout must still exist in this plan, not be in the
// past and not be a fixed commitment. Changes that fail are skipped and reported.
export function applyProposal(id: number, db: Db = getDb(), today = todayLocal()): ApplyResult | null {
  const proposal = getProposal(id, db);
  if (!proposal || proposal.status !== "pending") return null;
  const lines = describeChanges(proposal.changes, db);
  const fitness = currentFitness(today, db);
  const zones = planZones(getPlan(proposal.planId, db), fitness, db);
  const result: ApplyResult = { applied: 0, skipped: [] };
  // Changes of model rebuild weeks, so they run after the workout changes.
  const retunes: Extract<ProposalOp, { op: "setParams" }>[] = [];
  const by: WorkoutRationale["by"] = proposal.origin === "review" ? "review" : "ai";
  const because = (why: string | undefined, current: WorkoutRationale | null): WorkoutRationale | null | undefined =>
    why ? { ...(current ?? { purpose: "Changed by the coach.", metrics: {} }), text: why, by } : undefined;

  db.transaction((tx) => {
    const usable = (workoutId: number): PlannedWorkout | string => {
      const w = getWorkout(workoutId, tx as unknown as Db);
      if (!w || w.planId !== proposal.planId) return "the workout is no longer in the plan";
      if (w.date < today) return "the workout is in the past";
      if (w.fixed) return "fixed commitments are not changed";
      return w;
    };
    const update = (w: PlannedWorkout, set: Partial<typeof plannedWorkouts.$inferInsert>) =>
      tx
        .update(plannedWorkouts)
        .set({ ...set, edited: w.source !== "manual" ? true : w.edited, updatedAt: Date.now() })
        .where(eq(plannedWorkouts.id, w.id))
        .run();

    proposal.changes.forEach((c, i) => {
      const skip = (reason: string) => result.skipped.push({ change: lines[i], reason });
      if (c.op === "setParams") {
        if (c.fromDate < today) return skip("the date is in the past");
        if (!getPlan(proposal.planId, tx as unknown as Db)?.skeleton)
          return skip("a plan written by hand has no model to change");
        retunes.push(c);
        result.applied++;
        return;
      }
      if (c.op === "add") {
        if (c.date < today) return skip("the date is in the past");
        const spec: WorkoutSpec = { sport: c.sport, kind: c.kind, min: c.min, ...(c.work ? { work: c.work } : {}) };
        tx.insert(plannedWorkouts)
          .values({
            planId: proposal.planId,
            date: c.date,
            sport: c.sport,
            kind: c.kind,
            title: c.title,
            spec,
            steps: expandSpec(spec, zones),
            durationS: c.min * 60,
            intensity: c.intensity ?? (c.work ? "high" : (DEFAULT_INTENSITY[c.kind] ?? "low")),
            source: "ai",
            edited: true,
            rationale: because(c.why, null) ?? null,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          })
          .run();
        result.applied++;
        return;
      }
      if (c.op === "swap") {
        const a = usable(c.a);
        const b = usable(c.b);
        if (typeof a === "string") return skip(a);
        if (typeof b === "string") return skip(b);
        update(a, { date: b.date });
        update(b, { date: a.date });
        result.applied++;
        return;
      }
      const w = usable(c.workoutId);
      if (typeof w === "string") return skip(w);
      if (c.op === "move") {
        if (c.toDate < today) return skip("the new date is in the past");
        update(w, { date: c.toDate });
      } else if (c.op === "skip") {
        update(w, { status: "skipped" });
      } else {
        const base: WorkoutSpec = w.spec ?? {
          sport: w.sport,
          kind: w.kind,
          min: Math.round((w.durationS ?? 1800) / 60),
        };
        const { work: _old, ...rest } = base;
        const spec: WorkoutSpec = {
          ...rest,
          kind: c.kind ?? base.kind,
          min: c.min ?? base.min,
          ...(c.work === null ? {} : c.work ? { work: c.work } : base.work ? { work: base.work } : {}),
        };
        update(w, {
          kind: spec.kind,
          title: c.title ?? w.title,
          intensity: c.intensity ?? w.intensity,
          spec,
          steps: expandSpec(spec, zones),
          durationS: spec.min * 60,
          ...(c.why ? { rationale: because(c.why, w.rationale) } : {}),
        });
      }
      result.applied++;
    });
    tx.update(planProposals).set({ status: "applied", resolvedAt: Date.now() }).where(eq(planProposals.id, id)).run();
  });
  for (const r of retunes) retunePlan(proposal.planId, r.fromDate, { model: r.model, params: r.params }, db, today);
  touchPlan(proposal.planId, db);
  return result;
}

export function dismissProposal(id: number, db: Db = getDb()): boolean {
  const p = getProposal(id, db);
  if (!p || p.status !== "pending") return false;
  db.update(planProposals).set({ status: "dismissed", resolvedAt: Date.now() }).where(eq(planProposals.id, id)).run();
  return true;
}

// The workouts a change refers to must belong to the plan (checked when the coach proposes it).
export function unknownWorkouts(planId: number, changes: ProposalOp[], db: Db = getDb()): number[] {
  const ids = new Set(listWorkouts(planId, {}, db).map((w) => w.id));
  return changes.flatMap(workoutIdsOf).filter((id) => !ids.has(id));
}
