import { getDb, type Db } from "../db";
import { getSetting } from "../queries/settings";

export const AI_LANGUAGES = ["en", "it"] as const;
export type AiLanguage = (typeof AI_LANGUAGES)[number];

export type AiConfig = {
  baseUrl: string;
  model: string;
  numCtx: number;
  allowCloud: boolean;
  language: AiLanguage;
  autoFeedback: boolean;
};

export const DEFAULT_MODEL = "gpt-oss:20b";
const DEFAULT_BASE_URL = "http://localhost:11434";
// Ollama's own default context is small and silently truncates long prompts. Keep it constant:
// a different num_ctx per request makes Ollama reload the model.
const DEFAULT_NUM_CTX = 16384;

// Ollama Cloud models run on ollama.com through the local server; their tags end in ":cloud" or
// "-cloud" (kimi-k2.6:cloud, gpt-oss:120b-cloud). Using them sends your data off this machine.
export function isCloudModel(name: string): boolean {
  return /[:-]cloud$/i.test(name.trim());
}

// The server root, without a trailing slash or /api: that is what both the REST calls and the
// ai-sdk-ollama provider expect.
export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "").replace(/\/api$/, "");
}

// Settings chosen in the UI win over env vars, which win over the defaults.
export function aiConfig(db: Db = getDb()): AiConfig {
  const numCtx = Number(process.env.AI_NUM_CTX);
  return {
    baseUrl: normalizeBaseUrl(process.env.OLLAMA_BASE_URL || DEFAULT_BASE_URL),
    model: getSetting<string>("ai.model", db) || process.env.AI_MODEL || DEFAULT_MODEL,
    numCtx: Number.isInteger(numCtx) && numCtx >= 2048 ? numCtx : DEFAULT_NUM_CTX,
    allowCloud: getSetting<boolean>("ai.allowCloud", db) ?? false,
    language: getSetting<AiLanguage>("ai.language", db) ?? "en",
    autoFeedback: getSetting<boolean>("ai.autoFeedback", db) ?? false,
  };
}
