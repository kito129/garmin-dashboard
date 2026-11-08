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

export class AiUnavailableError extends Error {
  constructor(
    message: string,
    readonly code: AiErrorCode,
    readonly hint?: string,
  ) {
    super(message);
    this.name = "AiUnavailableError";
  }
}

function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const e = error as { status_code?: unknown; statusCode?: unknown; status?: unknown };
  const status = e.status_code ?? e.statusCode ?? e.status;
  return typeof status === "number" ? status : undefined;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    const cause = error.cause instanceof Error ? ` ${error.cause.message}` : "";
    return `${error.message}${cause}`;
  }
  return typeof error === "string" ? error : "Unknown error";
}

// One place that turns Ollama and AI SDK failures into something the UI can act on. Used for
// the preflight JSON responses and as the onError of streamed responses.
export function describeAiError(error: unknown, model?: string): AiErrorInfo {
  if (error instanceof AiUnavailableError) return { code: error.code, message: error.message, hint: error.hint };
  const message = messageOf(error);
  const status = statusOf(error);
  const name = model ? ` ${model}` : " <model>";

  if (/ECONNREFUSED|fetch failed|ENOTFOUND|EHOSTUNREACH|connect ETIMEDOUT/i.test(message)) {
    return {
      code: "unreachable",
      message: "Ollama is not reachable",
      hint: "Start the Ollama app. In Docker, OLLAMA_BASE_URL must point to http://host.docker.internal:11434.",
    };
  }
  if (/requires a newer version/i.test(message) || status === 412) {
    return { code: "outdated", message: "This model needs a newer Ollama", hint: "Update Ollama and try again." };
  }
  if (/more system memory|out of memory|insufficient memory/i.test(message)) {
    return {
      code: "memory",
      message: "Not enough memory to load the model",
      hint: "Pick a smaller model in Settings or lower AI_NUM_CTX, and close other memory-hungry apps.",
    };
  }
  if (/does not support (tools|thinking)/i.test(message)) {
    return { code: "capability", message, hint: "Choose a model with that capability in Settings." };
  }
  if (status === 401 || status === 403 || /unauthorized/i.test(message)) {
    return {
      code: "cloud-auth",
      message: "Ollama Cloud refused the request",
      hint: "Run `ollama signin` on the machine running Ollama.",
    };
  }
  if (status === 404 || /not found/i.test(message)) {
    return { code: "model-missing", message: `Model${name} is not installed`, hint: `Run \`ollama pull${name}\`.` };
  }
  return { code: "unknown", message };
}

// Preflight failures are answered as JSON before any stream starts.
export function aiErrorResponse(error: unknown, model?: string): Response {
  const info = describeAiError(error, model);
  const status = info.code === "busy" ? 409 : info.code === "unknown" ? 502 : 503;
  return Response.json({ error: info.message, code: info.code, hint: info.hint }, { status });
}
