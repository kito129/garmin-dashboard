import fs from "node:fs";
import path from "node:path";
import { getEnv } from "@/lib/env";
import { dataDir, type Db } from "./db";

export type BackupInfo = { name: string; file: string; bytes: number; createdAt: number };

// garmin-20261027-213514.db, or garmin-20261027-213514-2.db when two backups share a second.
// `make backup` writes the same names, so its files show up in the list too.
const NAME_RE = /^garmin-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-(\d+))?\.db$/;

// BACKUP_DIR lets the compose file keep backups outside the data volume, so deleting the volume
// does not delete the backups with it.
export const backupDir = () =>
  path.resolve(
    /*turbopackIgnore: true*/ getEnv().backupDir || path.join(/*turbopackIgnore: true*/ dataDir(), "backups"),
  );

const pad = (n: number) => String(n).padStart(2, "0");

const stamp = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

// A snapshot taken with SQLite's online backup API, so it is consistent while the app keeps writing
// (copying garmin.db while it is open could miss what is still in the -wal file).
export async function backupDatabase(db: Db, dir: string, now = new Date()): Promise<BackupInfo> {
  fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  let name = `garmin-${stamp(now)}.db`;
  for (let n = 2; fs.existsSync(path.join(/*turbopackIgnore: true*/ dir, name)); n++)
    name = `garmin-${stamp(now)}-${n}.db`;
  const file = path.join(/*turbopackIgnore: true*/ dir, name);
  await db.$client.backup(file);
  return { name, file, bytes: fs.statSync(/*turbopackIgnore: true*/ file).size, createdAt: now.getTime() };
}

export function listBackups(dir: string): BackupInfo[] {
  let names: string[];
  try {
    names = fs.readdirSync(/*turbopackIgnore: true*/ dir);
  } catch {
    return [];
  }
  return names
    .flatMap((name) => {
      const m = NAME_RE.exec(name);
      if (!m) return [];
      const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
      const file = path.join(/*turbopackIgnore: true*/ dir, name);
      const info: BackupInfo = {
        name,
        file,
        bytes: fs.statSync(/*turbopackIgnore: true*/ file).size,
        createdAt: new Date(y, mo - 1, d, h, mi, s).getTime(),
      };
      return [{ info, seq: Number(m[7] ?? 1) }];
    })
    .sort((a, b) => b.info.createdAt - a.info.createdAt || b.seq - a.seq)
    .map((x) => x.info);
}
