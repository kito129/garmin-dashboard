import type { SchedulerStatus } from "../contract/status";
import { getEnv } from "../env";
import { log } from "../log";
import { startSync } from "./run";

const globalState = globalThis as typeof globalThis & { __garminScheduler?: NodeJS.Timeout };

// Whether background sync runs. The scheduler and /api/status both read this, so they cannot disagree.
export function schedulerState(env: {
  garminApiKey: string | undefined;
  syncIntervalMinutes: number;
}): SchedulerStatus {
  if (!env.garminApiKey) return { enabled: false, reason: "no-key" };
  if (!(env.syncIntervalMinutes > 0)) return { enabled: false, reason: "interval-off" };
  return { enabled: true };
}

// Periodic background sync. SYNC_INTERVAL_MINUTES=0 turns it off (sync stays available in the UI).
export function startScheduler() {
  const { syncIntervalMinutes: minutes } = getEnv();
  const state = schedulerState(getEnv());
  if (!state.enabled) {
    if (state.reason === "no-key") log.warn("GARMIN_API_KEY is not set; background sync is disabled", { job: "sync" });
    return;
  }
  if (globalState.__garminScheduler) return;

  const tick = () => {
    const { started } = startSync();
    if (started) log.info("background sync started", { job: "sync" });
  };
  globalState.__garminScheduler = setInterval(tick, minutes * 60_000);
  globalState.__garminScheduler.unref();
  setTimeout(tick, 10_000).unref();
  log.info("background sync scheduled", { job: "sync", everyMinutes: minutes });
}
