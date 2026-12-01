import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { activities } from "../db/schema";
import {
  createThread,
  deleteThread,
  getThread,
  listThreads,
  NEW_THREAD_TITLE,
  renameThread,
  saveMessages,
  threadView,
} from "./coach";

const user = (id: string, text: string): UIMessage => ({ id, role: "user", parts: [{ type: "text", text }] });

describe("coach threads", () => {
  it("creates, titles from the first question, lists newest first and deletes", async () => {
    const db = createDb(":memory:");
    const first = createThread({ activityId: 42 }, db);
    await new Promise((r) => setTimeout(r, 2));
    const second = createThread({}, db);
    expect(getThread(first.id, db)).toMatchObject({
      title: NEW_THREAD_TITLE,
      context: { activityId: 42 },
      messages: [],
    });

    saveMessages(first.id, [user("m1", "  How was my long run\nlast Sunday?  ")], db);
    expect(getThread(first.id, db)?.title).toBe("How was my long run last Sunday?");
    expect(listThreads(db).map((t) => [t.id, t.messages])).toEqual([
      [first.id, 1],
      [second.id, 0],
    ]);

    renameThread(first.id, "Long run review", db);
    saveMessages(first.id, [user("m1", "something else")], db);
    expect(getThread(first.id, db)?.title).toBe("Long run review");

    deleteThread(first.id, db);
    expect(getThread(first.id, db)).toBeNull();
  });

  it("threadView attaches the context activity", () => {
    const db = createDb(":memory:");
    db.insert(activities)
      .values({
        id: 42,
        name: "Long run",
        typeKey: "running",
        sport: "running",
        startLocal: "2026-01-01 08:00:00",
        startUtc: 0,
        raw: {} as never,
        syncedAt: 0,
      })
      .run();
    const about = createThread({ activityId: 42 }, db);
    const general = createThread({}, db);

    expect(threadView(about.id, db)).toMatchObject({
      id: about.id,
      messages: [],
      activity: { id: 42, name: "Long run", date: "2026-01-01 08:00:00" },
    });
    expect(threadView(general.id, db)?.activity).toBeNull();
  });

  it("threadView returns null for an unknown id", () => {
    expect(threadView("nope", createDb(":memory:"))).toBeNull();
  });
});
