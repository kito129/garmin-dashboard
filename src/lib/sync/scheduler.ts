import { startSync } from "./run";

const globalState = globalThis as typeof globalThis & { __garminScheduler?: NodeJS.Timeout };

// Periodic background sync. SYNC_INTERVAL_MINUTES=0 turns it off (sync stays available in the UI).
export function startScheduler() {
  const minutes = Number(process.env.SYNC_INTERVAL_MINUTES ?? 30);
  if (!process.env.GARMIN_API_KEY && !process.env.API_KEY) {
    console.warn("[sync] GARMIN_API_KEY is not set; background sync is disabled");
    return;
  }
  if (!(minutes > 0) || globalState.__garminScheduler) return;

  const tick = () => {
    const { started } = startSync();
    if (started) console.log("[sync] background sync started");
  };
  globalState.__garminScheduler = setInterval(tick, minutes * 60_000);
  globalState.__garminScheduler.unref();
  setTimeout(tick, 10_000).unref();
  console.log(`[sync] background sync every ${minutes} min`);
}
