// Client-safe. AI routes report problems as JSON, either as the body of a failed request
// ({ error, hint }) or inside the stream ({ message, hint }); the AI SDK surfaces both as the
// message of an Error.
export type AiProblem = { message: string; hint?: string };

export function parseAiError(error: unknown): AiProblem {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const body = JSON.parse(raw) as { error?: string; message?: string; hint?: string };
    const message = body.error ?? body.message;
    if (message) return { message, hint: body.hint };
  } catch {
    // Not JSON: a network error or a plain message.
  }
  return { message: raw || "Something went wrong" };
}
