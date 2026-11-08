import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "../src/lib/db/index.ts";
import { copyData } from "./copy-data.mjs";

let dir;
let src;
let dst;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-copy-"));
  src = createDb(path.join(dir, "src.db"));
  dst = createDb(path.join(dir, "dst.db"));
});

afterEach(() => {
  src.$client.close();
  dst.$client.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const files = () => ({ src: path.join(dir, "src.db"), dst: path.join(dir, "dst.db") });
const all = (db, sql) => db.$client.prepare(sql).all();

const addActivity = (db, id, name = "run") =>
  db.$client
    .prepare(
      "insert into activities (id, name, type_key, sport, start_local, start_utc, raw, synced_at) values (?, ?, 'running', 'running', '2026-10-22 18:11:54', 1, '{}', 1)",
    )
    .run(id, name);

// A plan with one workout, optionally linked by hand to an activity. Returns the plan id.
const addPlan = (db, name, activityId = null) => {
  const plan = db.$client
    .prepare(
      "insert into training_plans (name, start_date, end_date, created_at, updated_at) values (?, '2026-10-26', '2027-03-01', 1, 1)",
    )
    .run(name);
  db.$client
    .prepare(
      "insert into planned_workouts (plan_id, date, sport, kind, title, activity_id, created_at, updated_at) values (?, '2026-10-27', 'running', 'easy', 'Lento', ?, 1, 1)",
    )
    .run(plan.lastInsertRowid, activityId);
  return Number(plan.lastInsertRowid);
};

const addHealth = (db, date) =>
  db.$client.prepare("insert into health_days (kind, date, raw, synced_at) values ('summary', ?, '{}', 1)").run(date);

const addInsight = (db, scope, ref) =>
  db.$client
    .prepare(
      "insert into ai_insights (scope, ref, content, model, prompt_version, input_hash, created_at) values (?, ?, 'text', 'm', 1, 'h', 1)",
    )
    .run(scope, ref);

describe("copyData", () => {
  it("replaces the plan and leaves activities and health alone", () => {
    addPlan(src, "Half marathon");
    addPlan(dst, "Old plan");
    addActivity(dst, 5, "dst only");
    addHealth(dst, "2026-10-01");

    copyData({ ...files(), what: ["plan"] });

    expect(all(dst, "select name from training_plans")).toEqual([{ name: "Half marathon" }]);
    expect(all(dst, "select title from planned_workouts")).toEqual([{ title: "Lento" }]);
    expect(all(dst, "select name from activities")).toEqual([{ name: "dst only" }]);
    expect(all(dst, "select date from health_days")).toEqual([{ date: "2026-10-01" }]);
  });

  it("keeps a plan's link to an activity that exists on both sides when activities are replaced", () => {
    addActivity(src, 10);
    addActivity(src, 11);
    addActivity(dst, 10);
    addPlan(dst, "Plan", 10);

    copyData({ ...files(), what: ["activities"] });

    expect(all(dst, "select id from activities order by id")).toEqual([{ id: 10 }, { id: 11 }]);
    expect(all(dst, "select activity_id from planned_workouts")).toEqual([{ activity_id: 10 }]);
  });

  it("unlinks a workout whose activity the target does not have, and says so", () => {
    addActivity(src, 99);
    addPlan(src, "Plan", 99);

    const report = copyData({ ...files(), what: ["plan"] });

    expect(all(dst, "select activity_id from planned_workouts")).toEqual([{ activity_id: null }]);
    expect(report.unlinked.plannedWorkouts).toBe(1);
  });

  it("copies injuries and their pain logs with health, dropping a link to an activity the target lacks", () => {
    const add = (db) => {
      db.$client
        .prepare(
          "insert into injuries (id, area, kind, start_date, status, created_at, updated_at) values (1, 'knee', 'ITBS', '2026-08-30', 'returning', 1, 1)",
        )
        .run();
      db.$client
        .prepare(
          "insert into pain_logs (injury_id, date, during, activity_id, created_at) values (1, '2026-11-01', 2, 999, 1)",
        )
        .run();
    };
    addActivity(src, 999);
    add(src);
    copyData({ ...files(), what: ["health"] });
    expect(all(dst, "select area from injuries")).toEqual([{ area: "knee" }]);
    expect(all(dst, "select activity_id from pain_logs")).toEqual([{ activity_id: null }]);
  });

  it("replaces health only", () => {
    addHealth(src, "2026-10-26");
    addHealth(src, "2026-10-27");
    addHealth(dst, "2026-09-01");
    addPlan(dst, "Keep me");

    copyData({ ...files(), what: ["health"] });

    expect(all(dst, "select date from health_days order by date")).toEqual([
      { date: "2026-10-26" },
      { date: "2026-10-27" },
    ]);
    expect(all(dst, "select name from training_plans")).toEqual([{ name: "Keep me" }]);
  });

  it("moves AI texts with what they are about: plan texts with the plan, activity texts with activities", () => {
    addInsight(src, "week", "plan:1:2026-10-26");
    addInsight(src, "activity", "10");
    addInsight(dst, "week", "plan:5:2026-09-01");
    addInsight(dst, "activity", "77");

    copyData({ ...files(), what: ["plan"] });

    expect(all(dst, "select scope, ref from ai_insights order by scope")).toEqual([
      { scope: "activity", ref: "77" },
      { scope: "week", ref: "plan:1:2026-10-26" },
    ]);
  });

  it("copies every group for 'all'", () => {
    addPlan(src, "Plan");
    addHealth(src, "2026-10-27");
    addActivity(src, 1);

    copyData({ ...files(), what: ["all"] });

    expect(all(dst, "select count(*) as n from training_plans")).toEqual([{ n: 1 }]);
    expect(all(dst, "select count(*) as n from health_days")).toEqual([{ n: 1 }]);
    expect(all(dst, "select count(*) as n from activities")).toEqual([{ n: 1 }]);
  });

  it("refuses a group it does not know", () => {
    expect(() => copyData({ ...files(), what: ["plans"] })).toThrow(/Unknown group "plans"/);
  });

  it("stops and changes nothing when the databases are at different versions", () => {
    addPlan(src, "Plan");
    addPlan(dst, "Keep me");
    src.$client
      .prepare("delete from __drizzle_migrations where rowid = (select max(rowid) from __drizzle_migrations)")
      .run();

    expect(() => copyData({ ...files(), what: ["plan"] })).toThrow(/different versions/);
    expect(all(dst, "select name from training_plans")).toEqual([{ name: "Keep me" }]);
  });

  it("rolls everything back when the copy would break a foreign key", () => {
    addPlan(dst, "Keep me");
    addHealth(dst, "2026-10-01");
    // A note for an activity that is not there: only possible with foreign keys off, as in a damaged file.
    src.$client.pragma("foreign_keys = OFF");
    src.$client.prepare("insert into activity_notes (activity_id, text, updated_at) values (404, 'orphan', 1)").run();
    addHealth(src, "2026-10-27");

    expect(() => copyData({ ...files(), what: ["health", "activities"] })).toThrow(/foreign key/i);

    expect(all(dst, "select date from health_days")).toEqual([{ date: "2026-10-01" }]);
    expect(all(dst, "select name from training_plans")).toEqual([{ name: "Keep me" }]);
  });

  describe("FIT files", () => {
    const fitDirs = () => {
      const srcFit = path.join(dir, "src-fit");
      const dstFit = path.join(dir, "dst-fit");
      fs.mkdirSync(srcFit);
      fs.mkdirSync(dstFit);
      return { srcFit, dstFit };
    };

    it("copies the missing ones with the activities and never overwrites an existing file", () => {
      const { srcFit, dstFit } = fitDirs();
      fs.writeFileSync(path.join(srcFit, "1.fit"), "from src");
      fs.writeFileSync(path.join(srcFit, "2.fit"), "from src");
      fs.writeFileSync(path.join(dstFit, "1.fit"), "already here");

      const report = copyData({ ...files(), what: ["activities"], srcFit, dstFit });

      expect(fs.readFileSync(path.join(dstFit, "1.fit"), "utf8")).toBe("already here");
      expect(fs.readFileSync(path.join(dstFit, "2.fit"), "utf8")).toBe("from src");
      expect(report.fit).toEqual({ copied: 1, skipped: 1 });
    });

    it("leaves them alone when activities are not copied", () => {
      const { srcFit, dstFit } = fitDirs();
      fs.writeFileSync(path.join(srcFit, "1.fit"), "from src");

      const report = copyData({ ...files(), what: ["health"], srcFit, dstFit });

      expect(fs.readdirSync(dstFit)).toEqual([]);
      expect(report.fit).toBeNull();
    });
  });
});
