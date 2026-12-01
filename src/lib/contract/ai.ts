import type { AiLanguage } from "../ai/languages";
import type { ProposalView } from "./plans";

export type AiErrorCode =
  | "unreachable"
  | "model-missing"
  | "cloud-disabled"
  | "cloud-auth"
  | "outdated"
  | "memory"
  | "capability"
  | "busy"
  | "unknown";

export type AiErrorInfo = { code: AiErrorCode; message: string; hint?: string };

export type OllamaModel = {
  name: string;
  sizeBytes: number | null;
  family: string | null;
  parameterSize: string | null;
  quantization: string | null;
  cloud: boolean;
  capabilities: string[];
  contextLength: number | null;
};

// GET /api/ai/status.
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

// Saved model output: the activity feedback, a week review or a plan summary.
export type AiInsight = {
  scope: "activity" | "week" | "plan";
  ref: string; // activity id, or "plan:<id>:<weekStart>"
  content: string;
  model: string;
  promptVersion: number;
  inputHash: string;
  createdAt: number;
};

// The saved feedback and whether what the model would see today differs from what it saw then.
export type InsightState = { insight: AiInsight | null; stale: boolean };

// Progress of a plan being written, stored on the plan row.
export type GenerationState = {
  status: "running" | "done" | "error" | "cancelled";
  done: number;
  total: number;
  model: string;
  startedAt: number;
  heartbeat: number;
  finishedAt?: number;
  error?: string;
  hint?: string;
  fallbacks: number; // weeks where the template draft was kept
};

export type ReviewState = { insight: AiInsight | null; stale: boolean; running: boolean; proposals: ProposalView[] };
