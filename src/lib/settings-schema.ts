import { z } from "zod";
import { AI_LANGUAGES } from "./ai/languages";

// Every key the settings API accepts, with the shape its value must have. The dashboard layout
// is sanitised by the client when it is read, so any JSON is stored as is.
export const SETTING_SCHEMAS = {
  "dashboard.layout": z.unknown(),
  "ai.model": z.string().trim().min(1).max(200),
  "ai.allowCloud": z.boolean(),
  "ai.language": z.enum(AI_LANGUAGES),
  "ai.autoFeedback": z.boolean(),
} satisfies Record<string, z.ZodType>;

export type SettingKey = keyof typeof SETTING_SCHEMAS;

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTING_SCHEMAS, key);
}

export function parseSetting(key: SettingKey, value: unknown): { ok: true; value: unknown } | { ok: false; error: string } {
  const result = SETTING_SCHEMAS[key].safeParse(value);
  if (!result.success) return { ok: false, error: result.error.issues.map((i) => i.message).join("; ") };
  return { ok: true, value: result.data ?? null };
}
