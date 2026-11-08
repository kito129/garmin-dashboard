import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { sanitizeHistory, trimForModel } from "./history";

const user = (id: string, text: string): UIMessage => ({ id, role: "user", parts: [{ type: "text", text }] });
const assistant = (id: string, parts: UIMessage["parts"]): UIMessage => ({ id, role: "assistant", parts });
const call = (tool: string, state: string, output: unknown = { total: 3 }) =>
  ({
    type: `tool-${tool}`,
    toolCallId: `${tool}-1`,
    state,
    input: {},
    output,
  }) as unknown as UIMessage["parts"][number];

describe("sanitizeHistory", () => {
  it("drops reasoning, unknown tools and unfinished calls", () => {
    const history = [
      user("u1", "How was my week?"),
      assistant("a1", [
        { type: "step-start" },
        { type: "reasoning", text: "thinking", state: "done" },
        call("findActivities", "output-available"),
        call("removedTool", "output-available"),
        call("getHealth", "input-available"),
        { type: "text", text: "Three runs." },
      ]),
      assistant("a2", [{ type: "step-start" }, call("removedTool", "output-available")]),
    ];
    const clean = sanitizeHistory(history, new Set(["findActivities", "getHealth"]));
    expect(clean).toHaveLength(2);
    expect(clean[1].parts.map((p) => p.type)).toEqual(["step-start", "tool-findActivities", "text"]);
  });
});

describe("trimForModel", () => {
  const long = "x".repeat(400);
  const history = [
    user("u1", "first question"),
    assistant("a1", [call("findActivities", "output-available", { rows: long }), { type: "text", text: long }]),
    user("u2", "second question"),
    assistant("a2", [call("getHealth", "output-available", { rows: long }), { type: "text", text: long }]),
    user("u3", "third question"),
    assistant("a3", [{ type: "text", text: "short" }]),
    user("u4", "latest question"),
  ];

  it("keeps everything that fits and stubs old tool outputs", () => {
    const { messages, earlierQuestions } = trimForModel(history, { budgetChars: 100_000 });
    expect(messages).toHaveLength(7);
    expect(earlierQuestions).toEqual([]);
    expect(JSON.stringify(messages[1])).toContain("left out to save space");
    expect(JSON.stringify(messages[3])).toContain("left out to save space"); // only the last 2 questions keep outputs
    expect(messages[0]).toBe(history[0]);
  });

  it("starts at a question and lists the questions that no longer fit", () => {
    const { messages, earlierQuestions } = trimForModel(history, { budgetChars: 700 });
    expect(messages[0].role).toBe("user");
    expect(messages.at(-1)?.id).toBe("u4");
    expect(earlierQuestions.length).toBeGreaterThan(0);
    expect(earlierQuestions[0]).toBe("first question");
  });

  it("always sends the newest question", () => {
    const { messages } = trimForModel([user("u1", "x".repeat(5000))], { budgetChars: 100 });
    expect(messages.map((m) => m.id)).toEqual(["u1"]);
  });
});
