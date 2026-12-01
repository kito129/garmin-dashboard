import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

// Runtime location of the SQLite file and FIT archive; excluded from build tracing so personal data
// never ends up in the standalone output or the Docker image.
export const dataDir = () => path.resolve(/*turbopackIgnore: true*/ getEnv().dataDir);

export function createDb(file: string) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db;
}

export type Db = ReturnType<typeof createDb>;

const globalState = globalThis as typeof globalThis & { __garminDb?: Db };

export function getDb(): Db {
  return (globalState.__garminDb ??= createDb(path.join(/*turbopackIgnore: true*/ dataDir(), "garmin.db")));
}

export { schema };
