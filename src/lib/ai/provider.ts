import type { LanguageModel } from "ai";
import { createOllama } from "ai-sdk-ollama";
import { type AiConfig, aiConfig, isCloudModel } from "./config";
import { AiUnavailableError } from "./errors";
import { showModel } from "./ollama";

export type PreparedModel = { model: LanguageModel; name: string; capabilities: string[] };

// gpt-oss always reasons and takes a level; other thinking models (qwen) take a boolean, and
// thinking slows them down a lot on this hardware, so it stays off there.
function thinkSetting(name: string, capabilities: string[]) {
  if (!capabilities.includes("thinking")) return {};
  return { think: name.startsWith("gpt-oss") ? ("low" as const) : false };
}

// Every AI call goes through here, so options like num_ctx stay identical between requests
// (a different num_ctx makes Ollama reload the model) and cloud models stay opt-in.
export async function prepareModel(
  options: { require?: "tools" } = {},
  cfg: AiConfig = aiConfig(),
): Promise<PreparedModel> {
  if (isCloudModel(cfg.model) && !cfg.allowCloud) {
    throw new AiUnavailableError(
      `${cfg.model} is an Ollama Cloud model`,
      "cloud-disabled",
      "Cloud models send your data to ollama.com. Allow them in Settings, or pick a local model.",
    );
  }
  const { capabilities } = await showModel(cfg.baseUrl, cfg.model);
  if (options.require && !capabilities.includes(options.require)) {
    throw new AiUnavailableError(
      `${cfg.model} does not support ${options.require}`,
      "capability",
      "The coach chat needs a model with tool calling, such as gpt-oss:20b. Pick one in Settings.",
    );
  }
  const ollama = createOllama({ baseURL: cfg.baseUrl });
  const model = ollama(cfg.model, {
    options: { num_ctx: cfg.numCtx },
    keep_alive: "10m",
    ...thinkSetting(cfg.model, capabilities),
  });
  return { model, name: cfg.model, capabilities };
}
