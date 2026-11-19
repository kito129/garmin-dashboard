import { describe, expect, it } from "vitest";
import { MAX_NOTE_LENGTH, noteInput } from "./activities";

describe("noteInput", () => {
  it("noteInput rejects 10 001 characters", () => {
    expect(noteInput.safeParse({ text: "a".repeat(MAX_NOTE_LENGTH) }).success).toBe(true);
    const r = noteInput.safeParse({ text: "a".repeat(10_001) });
    expect(r.error?.issues[0]).toMatchObject({ path: ["text"], message: "Notes are limited to 10000 characters" });
  });
});
