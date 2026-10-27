import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backupDatabase, backupDir, listBackups } from "./backup";
import { createDb } from "./db";
import { activities } from "./db/schema";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-backup-"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("backupDir", () => {
  it("defaults to a folder inside the data folder", () => {
    vi.stubEnv("DATA_DIR", dir);
    vi.stubEnv("BACKUP_DIR", "");
    expect(backupDir()).toBe(path.join(dir, "backups"));
  });

  it("uses BACKUP_DIR when it is set, so backups can live outside the data volume", () => {
    vi.stubEnv("DATA_DIR", dir);
    vi.stubEnv("BACKUP_DIR", path.join(dir, "elsewhere"));
    expect(backupDir()).toBe(path.join(dir, "elsewhere"));
  });
});

const run = {
  id: 1,
  name: "Morning run",
  typeKey: "running",
  sport: "running",
  startLocal: "2026-10-22 18:11:54",
  startUtc: 1792685514000,
  raw: { activityId: 1 },
  syncedAt: 1,
};

describe("backupDatabase", () => {
  it("writes a readable copy of the live database, creating the folder", async () => {
    const db = createDb(path.join(dir, "garmin.db"));
    db.insert(activities).values(run).run();

    const backup = await backupDatabase(db, path.join(dir, "backups", "manual"), new Date(2026, 9, 27, 21, 35, 14));

    expect(backup.name).toBe("garmin-20261027-213514.db");
    expect(backup.file).toBe(path.join(dir, "backups", "manual", "garmin-20261027-213514.db"));
    expect(backup.bytes).toBeGreaterThan(0);

    const copy = new Database(backup.file, { readonly: true });
    expect(copy.prepare("select name from activities").all()).toEqual([{ name: "Morning run" }]);
    copy.close();
  });

  it("does not overwrite a backup taken in the same second", async () => {
    const db = createDb(path.join(dir, "garmin.db"));
    const at = new Date(2026, 9, 27, 21, 35, 14);

    const first = await backupDatabase(db, dir, at);
    const second = await backupDatabase(db, dir, at);

    expect(second.name).not.toBe(first.name);
    expect(fs.existsSync(first.file)).toBe(true);
    expect(fs.existsSync(second.file)).toBe(true);
  });
});

describe("listBackups", () => {
  it("returns an empty list when the folder does not exist", () => {
    expect(listBackups(path.join(dir, "nope"))).toEqual([]);
  });

  it("lists database backups newest first and ignores everything else", () => {
    for (const name of [
      "garmin-20261023-001051.db",
      "garmin-20261023-001051.db-wal", // left behind by an old `make backup`
      "garmin-20261027-212743.db",
      "notes.txt",
    ]) {
      fs.writeFileSync(path.join(dir, name), "x");
    }

    const list = listBackups(dir);

    expect(list.map((b) => b.name)).toEqual(["garmin-20261027-212743.db", "garmin-20261023-001051.db"]);
    expect(list[0].createdAt).toBe(new Date(2026, 9, 27, 21, 27, 43).getTime());
    expect(list[0].bytes).toBe(1);
  });
});
