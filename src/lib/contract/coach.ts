import { z } from "zod";

const MAX_QUESTION_CHARS = 4_000;

// What the browser may send: one new question, as text. Everything else comes from the database.
export const incomingMessage = z.object({
  id: z.string().min(1).max(100),
  role: z.literal("user"),
  parts: z
    .array(z.object({ type: z.literal("text"), text: z.string().trim().min(1).max(MAX_QUESTION_CHARS) }))
    .min(1)
    .max(4),
});

// A missing or unreadable body starts a conversation without context.
export const threadStart = z.object({ context: z.object({ activityId: z.number().int() }).optional() }).default({});

export const threadRename = z.object({ title: z.string() });
