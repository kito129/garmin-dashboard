import { createUIMessageStreamResponse, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { createDb, type Db } from "../db";
import type { ActivitySummary } from "../garmin/types";
import { listActivities } from "../queries/activities";
import { getActivityDetail } from "../queries/activity-detail";
import { saveNote } from "../queries/annotations";
import { getInsight } from "../queries/insights";
import { toActivityRow, upsertActivities } from "../sync/activities";
import type { AiConfig } from "./config";
import { AiUnavailableError } from "./errors";
import { activityInsightState, streamActivityFeedback } from "./feedback";
import { isRunning } from "./inflight";
import type { PreparedModel } from "./provider";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

function streamingModel(deltas: string[], error?: Error): PreparedModel {
  const model = new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "stream-start", warnings: [] },
          { type: "text-start", id: "t" },
          ...deltas.map((delta) => ({ type: "text-delta", id: "t", delta })),
          ...(error
            ? [{ type: "error", error }]
            : [
                { type: "text-end", id: "t" },
                { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
              ]),
        ] as never[],
      }),
    }),
  });
  return { model, name: "mock:1b", capabilities: ["completion"] };
}

const cfg: AiConfig = {
  baseUrl: "http://x",
  model: "mock:1b",
  numCtx: 4096,
  allowCloud: false,
  language: "en",
  autoFeedback: false,
};

function seed(): Db {
  const db = createDb(":memory:");
  const summary: ActivitySummary = {
    activityId: 1,
    activityName: "Easy run",
    activityType: { typeKey: "running" },
    startTimeLocal: "2026-10-20 18:00:00",
    startTimeGMT: "2026-10-20 16:00:00",
    beginTimestamp: Date.parse("2026-10-20T16:00:00Z"),
    distance: 8000,
    duration: 2700,
    averageSpeed: 2.96,
  };
  upsertActivities(db, [toActivityRow(summary, 0)!]);
  return db;
}

async function waitFor(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 10));
}

describe("streamActivityFeedback", () => {
  it("streams the text and saves it, then flags it as outdated when the inputs change", async () => {
    const db = seed();
    const detail = getActivityDetail(1, db)!;
    const res = createUIMessageStreamResponse({
      stream: streamActivityFeedback(detail, {
        all: listActivities(db),
        db,
        language: "en",
        prepared: streamingModel(["**Summary** ", "Steady."]),
        cfg,
      }),
    });

    const body = await res.text();
    expect(body).toContain('"type":"text-delta"');
    expect(body).toContain("Steady.");
    await waitFor(() => getInsight("activity", "1", db) !== null);
    expect(getInsight("activity", "1", db)).toMatchObject({
      content: "**Summary** Steady.",
      model: "mock:1b",
      promptVersion: 3,
    });
    expect(activityInsightState(detail, { all: listActivities(db), db, language: "en" }).stale).toBe(false);

    saveNote(1, "Felt great", db);
    expect(activityInsightState(detail, { all: listActivities(db), db, language: "en" }).stale).toBe(true);
    expect(activityInsightState(detail, { all: listActivities(db), db, language: "it" }).stale).toBe(true);
  });

  it("still saves the feedback when the browser disconnects", async () => {
    const db = seed();
    const res = createUIMessageStreamResponse({
      stream: streamActivityFeedback(getActivityDetail(1, db)!, {
        all: listActivities(db),
        db,
        language: "en",
        prepared: streamingModel(["One ", "two."]),
        cfg,
      }),
    });
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    await waitFor(() => getInsight("activity", "1", db) !== null);
    expect(getInsight("activity", "1", db)?.content).toBe("One two.");
  });

  it("sends a failure inside the stream with its hint, and saves nothing", async () => {
    const db = seed();
    const failing = streamingModel(
      ["Half"],
      Object.assign(new Error("model requires more system memory (15 GiB)"), {}),
    );
    const res = createUIMessageStreamResponse({
      stream: streamActivityFeedback(getActivityDetail(1, db)!, {
        all: listActivities(db),
        db,
        language: "en",
        prepared: failing,
        cfg,
      }),
    });

    const body = await res.text();
    const errorLine = body.split("\n").find((l) => l.includes('"type":"error"'))!;
    const errorText = JSON.parse(errorLine.replace(/^data: /, "")).errorText;
    expect(JSON.parse(errorText)).toMatchObject({ code: "memory", hint: expect.stringContaining("smaller model") });
    await new Promise((r) => setTimeout(r, 50));
    expect(getInsight("activity", "1", db)).toBeNull();
  });

  it("streamActivityFeedback throws a busy AiUnavailableError while the activity is being written", async () => {
    const db = seed();
    const detail = getActivityDetail(1, db)!;
    const input = { all: listActivities(db), db, language: "en" as const, cfg };
    const first = streamActivityFeedback(detail, { ...input, prepared: streamingModel(["a", "b"]) });
    const second = () => streamActivityFeedback(detail, { ...input, prepared: streamingModel(["c"]) });
    expect(second).toThrow(AiUnavailableError);
    expect(second).toThrow(expect.objectContaining({ code: "busy" }));
    await createUIMessageStreamResponse({ stream: first }).text();
  });

  it("a failure before streaming releases the activity so the next request is not busy", () => {
    const db = seed();
    const detail = getActivityDetail(1, db)!;
    const input = { all: listActivities(db), db, language: "en" as const, cfg, prepared: streamingModel(["a"]) };
    db.$client.close();

    expect(() => streamActivityFeedback(detail, input)).toThrow(expect.not.objectContaining({ code: "busy" }));
    expect(isRunning("activity:1")).toBe(false);
  });
});
