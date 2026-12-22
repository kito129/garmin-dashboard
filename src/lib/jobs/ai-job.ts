import { randomUUID } from "node:crypto";
import { getDb, type Db } from "../db";
import { log } from "../log";
import { acquireLease, type Lease, readLease, releaseLease } from "./lease";

// One AI job at a time in the background (plan generation, weekly reviews, automatic feedback):
// Ollama runs one model at a time, and interactive requests should not wait behind a queue.
// The lease is short and renewed while the job works, so a crashed job frees it within minutes.

export const AI_JOB_KEY = "ai_job";
const TTL_MS = 2 * 60_000;
const HEARTBEAT_MS = 30_000;

export type AiJobInfo = {
  kind: "plan" | "review" | "feedback";
  ref: string;
  label: string;
  startedAt: number;
  progress?: { done: number; total: number };
};

const controllers = ((globalThis as typeof globalThis & { __aiJobs?: Map<string, AbortController> }).__aiJobs ??=
  new Map());

export function aiJobStatus(db: Db = getDb()): Lease<AiJobInfo> | null {
  return readLease<AiJobInfo>(db, AI_JOB_KEY);
}

export type JobHandle = { signal: AbortSignal; progress: (done: number, total: number) => void };

// Starts `work` in the background if no other AI job holds the lease. Resolves once it has started.
export function startAiJob(
  info: Omit<AiJobInfo, "startedAt">,
  work: (job: JobHandle) => Promise<void>,
  db: Db = getDb(),
): { started: true } | { started: false; current: Lease<AiJobInfo> | null } {
  const owner = randomUUID();
  const state: AiJobInfo = { ...info, startedAt: Date.now() };
  if (!acquireLease(db, AI_JOB_KEY, owner, state, TTL_MS)) return { started: false, current: aiJobStatus(db) };

  const controller = new AbortController();
  controllers.set(info.ref, controller);
  const renew = () => acquireLease(db, AI_JOB_KEY, owner, state, TTL_MS);
  const timer = setInterval(renew, HEARTBEAT_MS);
  timer.unref?.();

  void work({
    signal: controller.signal,
    progress: (done, total) => {
      state.progress = { done, total };
      renew();
    },
  })
    .catch((error) => log.error("ai job failed", { job: info.label, error }))
    .finally(() => {
      clearInterval(timer);
      controllers.delete(info.ref);
      releaseLease(db, AI_JOB_KEY, owner);
    });
  return { started: true };
}

// Stops the job working on `ref` if it runs in this process.
export function cancelAiJob(ref: string): boolean {
  const controller = controllers.get(ref);
  if (!controller) return false;
  controller.abort();
  return true;
}
