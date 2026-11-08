import { randomUUID } from "node:crypto";
import type { UIMessage } from "ai";
import { desc, eq } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { type CoachThreadContext, coachThreads } from "../db/schema";

export const NEW_THREAD_TITLE = "New conversation";
const TITLE_CHARS = 80;

export type ThreadSummary = {
  id: string;
  title: string;
  context: CoachThreadContext;
  updatedAt: number;
  messages: number;
};
export type Thread = {
  id: string;
  title: string;
  context: CoachThreadContext;
  messages: UIMessage[];
  createdAt: number;
  updatedAt: number;
};

export function createThread(context: CoachThreadContext = {}, db: Db = getDb()): Thread {
  const now = Date.now();
  const thread = {
    id: randomUUID(),
    title: NEW_THREAD_TITLE,
    context,
    messages: [] as UIMessage[],
    createdAt: now,
    updatedAt: now,
  };
  db.insert(coachThreads).values(thread).run();
  return thread;
}

export function getThread(id: string, db: Db = getDb()): Thread | null {
  const row = db.select().from(coachThreads).where(eq(coachThreads.id, id)).get();
  return row ? { ...row, messages: row.messages as UIMessage[] } : null;
}

export function listThreads(db: Db = getDb()): ThreadSummary[] {
  return db
    .select({
      id: coachThreads.id,
      title: coachThreads.title,
      context: coachThreads.context,
      updatedAt: coachThreads.updatedAt,
      messages: coachThreads.messages,
    })
    .from(coachThreads)
    .orderBy(desc(coachThreads.updatedAt))
    .all()
    .map((t) => ({ ...t, messages: t.messages.length }));
}

// The first question names the thread, unless it was renamed.
export function saveMessages(id: string, messages: UIMessage[], db: Db = getDb()) {
  const thread = getThread(id, db);
  if (!thread) return;
  const firstText = messages.find((m) => m.role === "user")?.parts.find((p) => p.type === "text");
  const title =
    thread.title === NEW_THREAD_TITLE && firstText && "text" in firstText
      ? firstText.text.replace(/\s+/g, " ").trim().slice(0, TITLE_CHARS) || NEW_THREAD_TITLE
      : thread.title;
  db.update(coachThreads).set({ messages, title, updatedAt: Date.now() }).where(eq(coachThreads.id, id)).run();
}

export function renameThread(id: string, title: string, db: Db = getDb()) {
  db.update(coachThreads)
    .set({ title: title.trim().slice(0, TITLE_CHARS) || NEW_THREAD_TITLE })
    .where(eq(coachThreads.id, id))
    .run();
}

export function deleteThread(id: string, db: Db = getDb()) {
  db.delete(coachThreads).where(eq(coachThreads.id, id)).run();
}
