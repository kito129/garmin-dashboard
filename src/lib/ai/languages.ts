// Client-safe: the Settings page imports this without pulling in the database.
export const AI_LANGUAGES = ["en", "it"] as const;
export type AiLanguage = (typeof AI_LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<AiLanguage, string> = { en: "English", it: "Italiano" };
