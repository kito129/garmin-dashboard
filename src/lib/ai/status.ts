import { aiJobStatus } from "../jobs/ai-job";
import { aiConfig, isCloudModel } from "./config";
import { type AiErrorInfo, describeAiError } from "./errors";
import type { AiLanguage } from "./languages";
import { listModels, type OllamaModel, ollamaVersion } from "./ollama";

export type AiStatus = {
  reachable: boolean;
  version: string | null;
  baseUrl: string;
  model: string;
  installed: boolean;
  capabilities: string[];
  cloud: boolean;
  allowCloud: boolean;
  language: AiLanguage;
  autoFeedback: boolean;
  numCtx: number;
  models: OllamaModel[];
  // What each feature can do with the configured model right now.
  features: { feedback: boolean; chat: boolean };
  // A background AI job holding the model (a plan being written), if any.
  busy: { label: string; progress?: { done: number; total: number } } | null;
  error?: AiErrorInfo;
};

export async function getAiStatus(): Promise<AiStatus> {
  const cfg = aiConfig();
  const job = aiJobStatus();
  const base = {
    busy: job ? { label: job.label, progress: job.progress } : null,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    cloud: isCloudModel(cfg.model),
    allowCloud: cfg.allowCloud,
    language: cfg.language,
    autoFeedback: cfg.autoFeedback,
    numCtx: cfg.numCtx,
  };
  try {
    const [version, models] = await Promise.all([ollamaVersion(cfg.baseUrl), listModels(cfg.baseUrl)]);
    const current = models.find((m) => m.name === cfg.model);
    const capabilities = current?.capabilities ?? [];
    const usable = Boolean(current) && (!base.cloud || cfg.allowCloud);
    const error = !current
      ? describeAiError(Object.assign(new Error("not found"), { status: 404 }), cfg.model)
      : base.cloud && !cfg.allowCloud
        ? {
            code: "cloud-disabled" as const,
            message: `${cfg.model} is an Ollama Cloud model`,
            hint: "Allow cloud models below, or pick a local model.",
          }
        : undefined;
    return {
      ...base,
      reachable: true,
      version,
      installed: Boolean(current),
      capabilities,
      models,
      features: { feedback: usable, chat: usable && capabilities.includes("tools") },
      error,
    };
  } catch (e) {
    return {
      ...base,
      reachable: false,
      version: null,
      installed: false,
      capabilities: [],
      models: [],
      features: { feedback: false, chat: false },
      error: describeAiError(e, cfg.model),
    };
  }
}
