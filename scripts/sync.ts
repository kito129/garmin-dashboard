// Run with: npm run sync -- [--full] [--fit-limit=N] [--reparse]
//   --full       re-read the whole activity history instead of the recent window
//   --fit-limit  download at most N FIT files (default: all pending)
//   --reparse    re-parse every stored .fit from disk (after parser changes)
import { syncNow } from "../src/lib/sync/run";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const fitLimit = Number(args.find((a) => a.startsWith("--fit-limit="))?.split("=")[1]) || undefined;

async function main() {
  const report = await syncNow({
    full: flag("full"),
    reparse: flag("reparse"),
    fitLimit,
    onFitProgress: (done, total, id, status) => {
      if (status !== "done" || done % 10 === 0 || done === total) {
        console.log(`  ${done}/${total} ${id} ${status}`);
      }
    },
  });
  if (!report) {
    console.error("The server is syncing right now; try again when it has finished.");
    process.exit(1);
  }

  const { activities, health, fits } = report;
  if (activities) {
    console.log(
      `Activities: fetched ${activities.fetched}, new ${activities.created}, skipped ${activities.skipped}` +
        (activities.since ? ` (since ${activities.since})` : " (full history)"),
    );
  }
  if (health) {
    console.log(
      `Health: ${Object.entries(health)
        .map(([kind, n]) => `${kind} ${n}`)
        .join(", ")} days`,
    );
  }
  if (fits) console.log(`FIT files: done ${fits.done}, missing ${fits.missing}, errors ${fits.error}`);
  const seconds = ((report.finishedAt ?? Date.now()) - report.startedAt) / 1000;
  console.log(`Finished in ${seconds.toFixed(1)}s`);
  if (report.error) {
    console.error(`Sync failed: ${report.error}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
