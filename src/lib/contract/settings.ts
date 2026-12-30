import { z } from "zod";
import { AI_LANGUAGES } from "../ai/languages";
import { chartPrefsSchema } from "../charts/prefs";
import { DATE_RE } from "../dates";

const VDOT_MESSAGE = "Enter a VDOT between 25 and 85";

// Every key the settings API accepts, with the shape its value must have. The dashboard layout
// is sanitised by the client when it is read, so any JSON is stored as is.
export const SETTING_SCHEMAS = {
  "dashboard.layout": z.unknown(),
  // What each sport's activity charts remember: view, visible metrics and their order, overlay, panel height.
  "charts.prefs": chartPrefsSchema,
  "ai.model": z.string().trim().min(1).max(200),
  "ai.allowCloud": z.boolean(),
  "ai.language": z.enum(AI_LANGUAGES),
  "ai.autoFeedback": z.boolean(),
  // A VDOT you set yourself; it replaces the one estimated from your runs.
  "training.vdot": z.object({
    value: z.number({ error: VDOT_MESSAGE }).min(25, { error: VDOT_MESSAGE }).max(85, { error: VDOT_MESSAGE }),
    note: z.string().trim().max(200).nullish(),
    setAt: z.string().regex(DATE_RE),
  }),
  // The km you aim to run in a calendar year; the analysis page shows progress against it.
  "training.yearlyKm": z.object({ km: z.number().positive().max(20000) }),
} satisfies Record<string, z.ZodType>;

export type SettingKey = keyof typeof SETTING_SCHEMAS;

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTING_SCHEMAS, key);
}

export function parseSetting(
  key: SettingKey,
  value: unknown,
): { ok: true; value: unknown } | { ok: false; error: string } {
  const result = SETTING_SCHEMAS[key].safeParse(value);
  if (!result.success)
    return {
      ok: false,
      error: result.error.issues
        .slice(0, 3)
        .map((i) => i.message)
        .join("; "),
    };
  return { ok: true, value: result.data ?? null };
}
