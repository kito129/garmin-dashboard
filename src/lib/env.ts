import { z } from "zod";

// Every variable the server reads, parsed on each call so tests can stub process.env after import.
// All of them are server-only. NEXT_RUNTIME/NEXT_PHASE (instrumentation.ts) and NEXT_PUBLIC_APP_VERSION
// (brand.tsx) are framework variables and stay where they are.
const text = z.string().optional().catch(undefined);

const schema = z.object({
  GARMIN_API_KEY: text,
  // Deprecated alias of GARMIN_API_KEY.
  API_KEY: text,
  DATA_DIR: text,
  BACKUP_DIR: text,
  DASHBOARD_PASSWORD: text,
  AUTH_SECRET: text,
  // 0 turns the scheduler off; anything that is not a number falls back to 30.
  SYNC_INTERVAL_MINUTES: z.coerce.number().catch(30),
  OLLAMA_BASE_URL: text,
  AI_MODEL: text,
  AI_NUM_CTX: z.coerce.number().int().min(2048).optional().catch(undefined),
});

export type Env = {
  garminApiKey: string | undefined;
  dataDir: string;
  backupDir: string | undefined;
  dashboardPassword: string | undefined;
  authSecret: string | undefined;
  syncIntervalMinutes: number;
  ollamaBaseUrl: string | undefined;
  aiModel: string | undefined;
  aiNumCtx: number | undefined;
};

export function getEnv(): Env {
  const e = schema.parse(process.env);
  return {
    garminApiKey: e.GARMIN_API_KEY ?? e.API_KEY,
    dataDir: e.DATA_DIR ?? "data",
    backupDir: e.BACKUP_DIR,
    dashboardPassword: e.DASHBOARD_PASSWORD,
    authSecret: e.AUTH_SECRET,
    syncIntervalMinutes: e.SYNC_INTERVAL_MINUTES,
    ollamaBaseUrl: e.OLLAMA_BASE_URL,
    aiModel: e.AI_MODEL,
    aiNumCtx: e.AI_NUM_CTX,
  };
}
