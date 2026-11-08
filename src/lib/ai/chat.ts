import {
  convertToModelMessages,
  createIdGenerator,
  createUIMessageStreamResponse,
  isStepCount,
  readUIMessageStream,
  streamText,
  toUIMessageStream,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import { z } from "zod";
import { getDb, type Db } from "../db";
import { listActivities } from "../queries/activities";
import { saveMessages, type Thread } from "../queries/coach";
import { currentFitness } from "../queries/fitness";
import { getActivePlan, getGoal } from "../queries/plans";
import { summarizeActivity } from "./context/activity";
import { streamErrorText } from "./feedback";
import { sanitizeHistory, trimForModel } from "./history";
import { beginRun, endRun } from "./inflight";
import { athleteProfile } from "./profile";
import { coachInstructions } from "./prompts/coach";
import type { PreparedModel } from "./provider";
import { coachTools } from "./tools";

const MAX_STEPS = 6;
const MAX_QUESTION_CHARS = 4_000;
const CHARS_PER_TOKEN = 3.5;
// Room left for history once instructions, tool definitions and the answer are counted.
const HISTORY_SHARE = 0.55;

// What the browser may send: one new question, as text. Everything else comes from the database.
export const incomingMessage = z.object({
  id: z.string().min(1).max(100),
  role: z.literal("user"),
  parts: z
    .array(z.object({ type: z.literal("text"), text: z.string().trim().min(1).max(MAX_QUESTION_CHARS) }))
    .min(1)
    .max(4),
});

export const threadKey = (id: string) => `thread:${id}`;

export async function streamCoachReply(
  thread: Thread,
  question: UIMessage,
  { prepared, numCtx, today, db = getDb() }: { prepared: PreparedModel; numCtx: number; today: string; db?: Db },
): Promise<Response> {
  const key = threadKey(thread.id);
  const controller = beginRun(key);
  if (!controller)
    return Response.json({ error: "The coach is still answering in this conversation" }, { status: 409 });

  const tools = coachTools({ db, today, threadId: thread.id });
  const history = [...sanitizeHistory(thread.messages, new Set(Object.keys(tools))), question];
  // Saved before the model runs, so the question survives a failed answer.
  saveMessages(thread.id, history, db);

  const { messages, earlierQuestions } = trimForModel(history, {
    budgetChars: numCtx * HISTORY_SHARE * CHARS_PER_TOKEN,
  });
  const attached = thread.context.activityId
    ? listActivities(db).find((a) => a.id === thread.context.activityId)
    : null;
  const activePlan = getActivePlan(db);
  const goal = activePlan?.goalId ? getGoal(activePlan.goalId, db) : null;
  const instructions = coachInstructions({
    today,
    profile: athleteProfile(currentFitness(today, db)),
    attached: attached ? summarizeActivity(attached) : null,
    earlierQuestions,
    plan: activePlan
      ? `"${activePlan.name}", ${activePlan.startDate} to ${activePlan.endDate}${goal ? `, toward ${goal.name} on ${goal.eventDate}` : ""}`
      : null,
  });

  const result = streamText({
    model: prepared.model,
    instructions,
    messages: await convertToModelMessages(messages, { tools, ignoreIncompleteToolCalls: true }),
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    temperature: 0.3,
    abortSignal: controller.signal,
  });
  const ui = toUIMessageStream({
    stream: result.stream,
    originalMessages: history,
    generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
    sendReasoning: false,
    onError: (e) => streamErrorText(e, prepared.name),
  });
  // One copy goes to the browser, the other is read here to save the answer, so it is saved
  // even if the browser navigates away mid-answer (the response stream is then cancelled).
  const [toBrowser, toSave] = ui.tee();
  void saveAnswer(toSave, history, { threadId: thread.id, tools: new Set(Object.keys(tools)), db }).finally(() =>
    endRun(key, controller),
  );
  return createUIMessageStreamResponse({ stream: toBrowser });
}

async function saveAnswer(
  stream: ReadableStream<UIMessageChunk>,
  history: UIMessage[],
  { threadId, tools, db }: { threadId: string; tools: Set<string>; db: Db },
) {
  let answer: UIMessage | undefined;
  for await (const snapshot of readUIMessageStream({ stream, terminateOnError: false })) answer = snapshot;
  if (answer?.parts.length) saveMessages(threadId, sanitizeHistory([...history, answer], tools), db);
}
