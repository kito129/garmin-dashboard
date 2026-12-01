import { streamText, toUIMessageStream, type UIMessageChunk } from "ai";
import { getDb, type Db } from "../db";
import type { ActivityListItem } from "../contract/activities";
import type { InsightState } from "../contract/ai";
import type { ActivityDetail } from "../queries/activity-detail";
import { getInsight, saveInsight } from "../queries/insights";
import type { AiConfig } from "./config";
import { buildActivityContext } from "./context/activity";
import { AiUnavailableError, describeAiError } from "./errors";
import { hashOf } from "./hash";
import { beginRun, endRun } from "./inflight";
import { ACTIVITY_FEEDBACK_VERSION, activityFeedbackInstructions } from "./prompts/activity-feedback";
import { athleteProfileBefore } from "./profile";
import type { PreparedModel } from "./provider";
import type { AiLanguage } from "./languages";

type Input = { all: ActivityListItem[]; db?: Db; language: AiLanguage };

export function activityFeedbackInput(detail: ActivityDetail, { all, db = getDb(), language }: Input) {
  const { startUtc, startLocal } = detail.activity;
  const context = {
    ...buildActivityContext(detail, { all, db }),
    athlete: athleteProfileBefore(startUtc, startLocal.slice(0, 10), db),
  };
  return { context, inputHash: hashOf({ v: ACTIVITY_FEEDBACK_VERSION, lang: language, ctx: context }) };
}

// The saved feedback and whether what the model would see today differs from what it saw then.
export function activityInsightState(detail: ActivityDetail, input: Input): InsightState {
  const insight = getInsight("activity", String(detail.activity.id), input.db);
  if (!insight) return { insight: null, stale: false };
  return { insight, stale: insight.inputHash !== activityFeedbackInput(detail, input).inputHash };
}

// Errors travel inside the stream as JSON, so the card can show the hint as well as the message.
export const streamErrorText = (error: unknown, model: string) => JSON.stringify(describeAiError(error, model));

export function streamActivityFeedback(
  detail: ActivityDetail,
  input: Input & { prepared: PreparedModel; cfg: AiConfig },
): ReadableStream<UIMessageChunk> {
  const id = detail.activity.id;
  const key = `activity:${id}`;
  const controller = beginRun(key);
  if (!controller) throw new AiUnavailableError("Feedback for this activity is already being written", "busy");

  // Until streamText takes over, nothing else ends the run, so a throw here must release the activity.
  try {
    const { context, inputHash } = activityFeedbackInput(detail, input);
    const result = streamText({
      model: input.prepared.model,
      instructions: activityFeedbackInstructions(input.language),
      prompt: JSON.stringify(context),
      temperature: 0.4,
      abortSignal: controller.signal,
      onEnd: ({ text, finishReason }) => {
        endRun(key, controller);
        if (text.trim() && (finishReason === "stop" || finishReason === "length")) {
          saveInsight(
            {
              scope: "activity",
              ref: String(id),
              content: text.trim(),
              model: input.prepared.name,
              promptVersion: ACTIVITY_FEEDBACK_VERSION,
              inputHash,
            },
            input.db,
          );
        }
      },
      onError: () => endRun(key, controller),
      onAbort: () => endRun(key, controller),
    });
    // Keep generating (and save the result) even if the browser navigates away.
    void result.consumeStream();
    return toUIMessageStream({
      stream: result.stream,
      sendReasoning: false,
      onError: (e) => streamErrorText(e, input.prepared.name),
    });
  } catch (e) {
    endRun(key, controller);
    throw e;
  }
}
