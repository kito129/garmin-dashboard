// Run with: npm run sync -- [--full] [--fit-limit=N] [--reparse]
//   --full       re-read the whole activity history instead of the recent window
//   --fit-limit  download at most N FIT files (default: all pending)
//   --reparse    re-parse every stored .fit from disk (after parser changes)
import { getDb } from "../src/lib/db";
import { activities } from "../src/lib/db/schema";
import { syncActivities } from "../src/lib/sync/activities";
import { syncPendingFits } from "../src/lib/sync/fit";
import { syncHealth } from "../src/lib/sync/health";
import { getSyncStatus } from "../src/lib/sync/run";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const fitLimit = Number(args.find((a) => a.startsWith("--fit-limit="))?.split("=")[1]) || undefined;

async function main() {
  const db = getDb();
  if (getSyncStatus(db).running) {
    console.error("The server is syncing right now; try again when it has finished.");
    process.exit(1);
  }

  console.log("Syncing activities…");
  const result = await syncActivities(db, { full: flag("full") });
  console.log(
    `  fetched ${result.fetched}, new ${result.created}, skipped ${result.skipped}` +
      (result.since ? ` (since ${result.since})` : " (full history)"),
  );

  console.log("Syncing health data…");
  const health = await syncHealth(db, { full: flag("full") });
  console.log(
    `  ${Object.entries(health)
      .map(([kind, n]) => `${kind} ${n}`)
      .join(", ")} days`,
  );

  if (flag("reparse")) db.update(activities).set({ fitStatus: "pending" }).run();

  console.log("Syncing FIT files…");
  const started = Date.now();
  const fits = await syncPendingFits(db, {
    limit: fitLimit,
    onProgress: (done, total, id, status) => {
      if (status !== "done" || done % 10 === 0 || done === total) {
        console.log(`  ${done}/${total} ${id} ${status}`);
      }
    },
  });
  console.log(
    `  done ${fits.done}, missing ${fits.missing}, errors ${fits.error} in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
