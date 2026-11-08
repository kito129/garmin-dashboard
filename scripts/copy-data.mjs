// Replaces groups of data in one database with the same groups from another one:
//
//   node scripts/copy-data.mjs --src a/garmin.db --dst b/garmin.db --what plan,health \
//        [--src-fit a/fit --dst-fit b/fit]
//
// Plain Node with only better-sqlite3, so it runs on the host and inside the production image
// (`make copy` drives both). Take a snapshot of the target first: the copy replaces, it does not merge.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Resolved from the working directory, where node_modules is both on the host and in the image.
const Database = createRequire(path.join(process.cwd(), "noop.js"))("better-sqlite3");

// Parents come before their children. Activity ids are Garmin's, so they mean the same thing in
// every database; plan, goal and proposal ids are not, so AI texts about a plan travel with the plan.
export const GROUPS = {
  plan: [
    { table: "training_goals" },
    { table: "training_plans" },
    { table: "planned_workouts" },
    { table: "plan_proposals" },
    { table: "ai_insights", where: "scope IN ('week', 'plan')" },
  ],
  activities: [
    { table: "activities" },
    { table: "activity_fit" },
    { table: "activity_notes" },
    { table: "padel_matches" },
    { table: "ai_insights", where: "scope = 'activity'" },
  ],
  health: [{ table: "health_days" }, { table: "injuries" }, { table: "pain_logs" }],
  coach: [{ table: "coach_threads" }],
};
// Not copied on purpose: sync_state (Garmin token, sync lease) and settings.

const parseGroups = (what) => {
  const names = what.includes("all") ? Object.keys(GROUPS) : what;
  for (const name of names)
    if (!(name in GROUPS)) throw new Error(`Unknown group "${name}" (use ${Object.keys(GROUPS).join(", ")} or all)`);
  return Object.keys(GROUPS).filter((name) => names.includes(name));
};

const where = (t) => (t.where ? ` WHERE ${t.where}` : "");

function copyFitFiles(srcFit, dstFit) {
  fs.mkdirSync(dstFit, { recursive: true });
  let copied = 0;
  let skipped = 0;
  for (const name of fs.existsSync(srcFit) ? fs.readdirSync(srcFit) : []) {
    const to = path.join(dstFit, name);
    if (fs.existsSync(to)) {
      skipped++;
    } else {
      fs.cpSync(path.join(srcFit, name), to, { recursive: true });
      copied++;
    }
  }
  return { copied, skipped };
}

export function copyData({ src, dst, what, srcFit, dstFit }) {
  const groups = parseGroups(what);
  const db = new Database(dst, { fileMustExist: true });
  try {
    db.pragma("busy_timeout = 10000");
    // Off before the transaction (it cannot be changed inside one): replacing activities must not
    // cascade or null the plan's links; they are checked and repaired below instead.
    db.pragma("foreign_keys = OFF");
    db.prepare("ATTACH DATABASE ? AS src").run(src);

    const migrations = (schema) =>
      db.prepare(`SELECT hash FROM ${schema}.__drizzle_migrations ORDER BY rowid`).pluck().all();
    const [mine, theirs] = [migrations("main"), migrations("src")];
    if (JSON.stringify(mine) !== JSON.stringify(theirs)) {
      throw new Error(
        `The databases are at different versions (${theirs.length} migrations in the source, ${mine.length} in the target). Start the older app once so it migrates, then try again.`,
      );
    }

    const count = (t) =>
      db
        .prepare(`SELECT count(*) FROM main.${t.table}${where(t)}`)
        .pluck()
        .get();
    const unlinked = { plannedWorkouts: 0, goals: 0, painLogs: 0, proposalThreads: 0 };

    const replace = db.transaction(() => {
      const tables = [];
      for (const group of groups) {
        const parts = GROUPS[group];
        const before = parts.map(count);
        for (const t of [...parts].reverse()) db.prepare(`DELETE FROM main.${t.table}${where(t)}`).run();
        for (const t of parts) {
          const cols = db
            .pragma(`main.table_info(${t.table})`)
            .map((c) => `"${c.name}"`)
            .join(", ");
          db.prepare(`INSERT INTO main.${t.table} (${cols}) SELECT ${cols} FROM src.${t.table}${where(t)}`).run();
        }
        parts.forEach((t, i) => tables.push({ group, table: t.table, before: before[i], after: count(t) }));
      }

      // What ON DELETE SET NULL would have done, but only for links that really are dangling now.
      if (groups.includes("plan") || groups.includes("activities")) {
        unlinked.plannedWorkouts = db
          .prepare(
            "UPDATE planned_workouts SET activity_id = NULL WHERE activity_id IS NOT NULL AND activity_id NOT IN (SELECT id FROM main.activities)",
          )
          .run().changes;
        unlinked.goals = db
          .prepare(
            "UPDATE training_goals SET result_activity_id = NULL WHERE result_activity_id IS NOT NULL AND result_activity_id NOT IN (SELECT id FROM main.activities)",
          )
          .run().changes;
        unlinked.goals += db
          .prepare(
            "UPDATE training_goals SET reference_activity_id = NULL WHERE reference_activity_id IS NOT NULL AND reference_activity_id NOT IN (SELECT id FROM main.activities)",
          )
          .run().changes;
      }
      if (groups.includes("health") || groups.includes("activities")) {
        unlinked.painLogs = db
          .prepare(
            "UPDATE pain_logs SET activity_id = NULL WHERE activity_id IS NOT NULL AND activity_id NOT IN (SELECT id FROM main.activities)",
          )
          .run().changes;
      }
      if (groups.includes("plan") || groups.includes("coach")) {
        unlinked.proposalThreads = db
          .prepare(
            "UPDATE plan_proposals SET thread_id = NULL WHERE thread_id IS NOT NULL AND thread_id NOT IN (SELECT id FROM main.coach_threads)",
          )
          .run().changes;
      }

      const broken = db.pragma("foreign_key_check");
      if (broken.length) {
        throw new Error(
          `Foreign key check failed (${broken.length} broken reference${broken.length > 1 ? "s" : ""}, first in ${broken[0].table}); nothing was changed.`,
        );
      }
      return tables;
    });
    const tables = replace.immediate();

    const fit = groups.includes("activities") && srcFit && dstFit ? copyFitFiles(srcFit, dstFit) : null;
    return { tables, unlinked, fit };
  } finally {
    db.close();
  }
}

function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split(/=(.*)/s).slice(0, 2)));
  if (!args.src || !args.dst || !args.what) {
    console.error(
      "Usage: copy-data.mjs --src=FILE --dst=FILE --what=plan,activities,health,coach|all [--src-fit=DIR --dst-fit=DIR]",
    );
    process.exit(2);
  }
  try {
    const report = copyData({
      src: args.src,
      dst: args.dst,
      what: args.what.split(","),
      srcFit: args["src-fit"],
      dstFit: args["dst-fit"],
    });
    for (const t of report.tables) console.log(`  ${t.table.padEnd(18)} ${String(t.before).padStart(6)} -> ${t.after}`);
    const { plannedWorkouts, goals, painLogs, proposalThreads } = report.unlinked;
    if (plannedWorkouts + goals + painLogs + proposalThreads) {
      console.log(
        `  unlinked: ${plannedWorkouts} workouts, ${goals} goals, ${painLogs} pain logs, ${proposalThreads} proposals (their activity or chat is not in the target)`,
      );
    }
    if (report.fit) console.log(`  FIT files: ${report.fit.copied} copied, ${report.fit.skipped} already there`);
  } catch (error) {
    console.error(`copy-data: ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
