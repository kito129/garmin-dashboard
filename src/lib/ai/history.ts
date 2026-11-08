import type { UIMessage } from "ai";

// Chat history management for small local models: what is stored stays whole, what is sent to
// the model is cleaned up and trimmed to a budget.

type Part = UIMessage["parts"][number];

const toolNameOf = (part: Part): string | null => {
  if (part.type === "dynamic-tool") return (part as { toolName: string }).toolName;
  return part.type.startsWith("tool-") ? part.type.slice("tool-".length) : null;
};
const FINISHED = new Set(["output-available", "output-error"]);
const OMITTED = { note: "Earlier result left out to save space; call the tool again if you need it." };

// Drops what the model must not see again: reasoning, calls to tools that no longer exist (a
// renamed tool would otherwise break the whole thread) and calls that never finished.
export function sanitizeHistory(messages: UIMessage[], tools: Set<string>): UIMessage[] {
  return messages
    .map((m) => ({
      ...m,
      parts: m.parts.filter((part) => {
        if (part.type === "reasoning") return false;
        const tool = toolNameOf(part);
        if (tool === null) return true;
        return tools.has(tool) && FINISHED.has((part as { state: string }).state);
      }),
    }))
    .filter((m) => m.parts.some((p) => p.type !== "step-start"));
}

const sizeOf = (m: UIMessage) => JSON.stringify(m.parts).length;
const textOf = (m: UIMessage) =>
  m.parts
    .filter((p): p is Extract<Part, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join(" ");

// Keeps the most recent messages that fit in `budgetChars` (about 3.5 characters per token),
// always starting at a question. An assistant message holds all of its steps, so a tool call
// is never separated from its result. Tool outputs older than the last `fullTurns` questions are
// replaced by a stub. The questions that did not fit are returned so the prompt can mention them.
export function trimForModel(
  messages: UIMessage[],
  { budgetChars, fullTurns = 2 }: { budgetChars: number; fullTurns?: number },
): { messages: UIMessage[]; earlierQuestions: string[] } {
  const userIndexes = messages.flatMap((m, i) => (m.role === "user" ? [i] : []));
  const keepOutputsFrom = userIndexes.at(-fullTurns) ?? 0;
  const slim = messages.map((m, i) =>
    i >= keepOutputsFrom || m.role !== "assistant"
      ? m
      : {
          ...m,
          parts: m.parts.map((p) =>
            toolNameOf(p) && (p as { state: string }).state === "output-available"
              ? ({ ...p, output: OMITTED } as Part)
              : p,
          ),
        },
  );

  let start = slim.length;
  let used = 0;
  for (let i = slim.length - 1; i >= 0; i--) {
    used += sizeOf(slim[i]);
    if (used > budgetChars && start < slim.length) break;
    if (slim[i].role === "user") start = i;
  }
  // The newest question always goes in, even if it alone is over the budget.
  if (start === slim.length) start = userIndexes.at(-1) ?? 0;

  return {
    messages: slim.slice(start),
    earlierQuestions: messages
      .slice(0, start)
      .filter((m) => m.role === "user")
      .map((m) => textOf(m).slice(0, 160)),
  };
}
