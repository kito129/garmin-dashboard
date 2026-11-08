import { createUIMessageStreamResponse, simulateReadableStream, type UIMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { createDb, type Db } from "../db";
import type { ActivitySummary } from "../garmin/types";
import { createThread, getThread } from "../queries/coach";
import { toActivityRow, upsertActivities } from "../sync/activities";
import { incomingMessage } from "../contract/coach";
import { streamCoachReply, threadKey } from "./chat";
import { isRunning } from "./inflight";
import type { PreparedModel } from "./provider";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};
const finish = (reason: string) => ({ type: "finish", finishReason: { unified: reason, raw: undefined }, usage });

// First step: the model looks up runs. Second step: it answers with what the tool returned.
function toolThenAnswer(): { prepared: PreparedModel; prompts: unknown[] } {
  const prompts: unknown[] = [];
  let step = 0;
  const model = new MockLanguageModelV4({
    doStream: async (options) => {
      prompts.push(options.prompt);
      const chunks =
        step++ === 0
          ? [
              { type: "stream-start", warnings: [] },
              {
                type: "tool-call",
                toolCallId: "c1",
                toolName: "findActivities",
                input: JSON.stringify({ sport: "running" }),
              },
              finish("tool-calls"),
            ]
          : [
              { type: "stream-start", warnings: [] },
              { type: "text-start", id: "t" },
              { type: "text-delta", id: "t", delta: "You ran once, on 20 October." },
              { type: "text-end", id: "t" },
              finish("stop"),
            ];
      return { stream: simulateReadableStream({ chunks: chunks as never[] }) };
    },
  });
  return { prepared: { model, name: "mock:1b", capabilities: ["completion", "tools"] }, prompts };
}

function seed(): Db {
  const db = createDb(":memory:");
  const run: ActivitySummary = {
    activityId: 7,
    activityName: "Evening run",
    activityType: { typeKey: "running" },
    startTimeLocal: "2026-10-20 18:00:00",
    startTimeGMT: "2026-10-20 16:00:00",
    beginTimestamp: Date.parse("2026-10-20T16:00:00Z"),
    distance: 8000,
    duration: 2700,
  };
  upsertActivities(db, [toActivityRow(run, 0)!]);
  return db;
}

const question = (text: string): UIMessage => ({ id: "q1", role: "user", parts: [{ type: "text", text }] });

async function settle(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 10));
}

describe("streamCoachReply", () => {
  it("runs the tools, streams the answer and saves the whole exchange", async () => {
    const db = seed();
    const thread = createThread({ activityId: 7 }, db);
    const { prepared, prompts } = toolThenAnswer();
    const res = createUIMessageStreamResponse({
      stream: await streamCoachReply(thread, question("How many runs this week?"), {
        prepared,
        numCtx: 8192,
        today: "2026-10-24",
        db,
      }),
    });

    const body = await res.text();
    expect(body).toContain('"type":"tool-output-available"');
    expect(body).toContain("You ran once, on 20 October.");
    await settle(() => (getThread(thread.id, db)?.messages.length ?? 0) === 2);

    const saved = getThread(thread.id, db)!;
    expect(saved.title).toBe("How many runs this week?");
    const answer = saved.messages[1];
    expect(answer.role).toBe("assistant");
    const toolPart = answer.parts.find((p) => p.type === "tool-findActivities") as {
      state: string;
      output: { total: number };
    };
    expect(toolPart).toMatchObject({ state: "output-available", output: { total: 1 } });
    expect(answer.parts.at(-1)).toMatchObject({ type: "text", text: "You ran once, on 20 October." });

    // The attached activity and the athlete profile are in the instructions the model got.
    const system = JSON.stringify(prompts[0]);
    expect(system).toContain("Evening run");
    expect(system).toContain("Saturday, 24 October 2026");
  });

  it("finishes and saves the answer when the browser disconnects", async () => {
    const db = seed();
    const thread = createThread({}, db);
    const res = createUIMessageStreamResponse({
      stream: await streamCoachReply(thread, question("Runs?"), {
        prepared: toolThenAnswer().prepared,
        numCtx: 8192,
        today: "2026-10-24",
        db,
      }),
    });
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    await settle(() => (getThread(thread.id, db)?.messages.length ?? 0) === 2);
    expect(getThread(thread.id, db)?.messages[1].parts.at(-1)).toMatchObject({
      type: "text",
      text: "You ran once, on 20 October.",
    });
  });

  it("keeps the question when the model fails", async () => {
    const db = seed();
    const thread = createThread({}, db);
    const broken = new MockLanguageModelV4({
      doStream: async () => {
        throw Object.assign(new Error("fetch failed"), { cause: new Error("connect ECONNREFUSED 127.0.0.1:11434") });
      },
    });
    const res = createUIMessageStreamResponse({
      stream: await streamCoachReply(thread, question("Hello?"), {
        prepared: { model: broken, name: "mock:1b", capabilities: ["tools"] },
        numCtx: 8192,
        today: "2026-10-24",
        db,
      }),
    });
    expect(await res.text()).toContain("unreachable");
    expect(getThread(thread.id, db)?.messages.map((m) => m.id)).toEqual(["q1"]);
  });

  it("streamCoachReply throws a busy AiUnavailableError while the thread is answering", async () => {
    const db = seed();
    const thread = createThread({}, db);
    const options = { numCtx: 8192, today: "2026-10-24", db };
    const first = await streamCoachReply(thread, question("Runs?"), {
      ...options,
      prepared: toolThenAnswer().prepared,
    });
    const second = streamCoachReply(thread, question("Again?"), { ...options, prepared: toolThenAnswer().prepared });
    await expect(second).rejects.toMatchObject({ code: "busy" });
    await createUIMessageStreamResponse({ stream: first }).text();
    await settle(() => (getThread(thread.id, db)?.messages.length ?? 0) === 2);
  });

  it("a failure before streaming releases the thread so the next message is not busy", async () => {
    const db = seed();
    const thread = createThread({}, db);
    const options = { numCtx: 8192, today: "2026-10-24" };
    db.$client.close();
    await expect(
      streamCoachReply(thread, question("Runs?"), { ...options, prepared: toolThenAnswer().prepared, db }),
    ).rejects.not.toMatchObject({ code: "busy" });
    expect(isRunning(threadKey(thread.id))).toBe(false);

    const freshDb = seed();
    const sameThread = { ...createThread({}, freshDb), id: thread.id };
    const stream = await streamCoachReply(sameThread, question("Again?"), {
      ...options,
      prepared: toolThenAnswer().prepared,
      db: freshDb,
    });
    await createUIMessageStreamResponse({ stream }).text();
    await settle(() => !isRunning(threadKey(thread.id)));
  });

  it("accepts only a text question from the browser", () => {
    expect(incomingMessage.safeParse({ id: "a", role: "user", parts: [{ type: "text", text: "Hi" }] }).success).toBe(
      true,
    );
    expect(
      incomingMessage.safeParse({ id: "a", role: "assistant", parts: [{ type: "text", text: "Hi" }] }).success,
    ).toBe(false);
    expect(incomingMessage.safeParse({ id: "a", role: "user", parts: [{ type: "text", text: " " }] }).success).toBe(
      false,
    );
  });
});
