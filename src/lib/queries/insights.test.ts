import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { deleteInsight, getInsight, saveInsight } from "./insights";

const insight = {
  scope: "activity" as const,
  ref: "42",
  content: "Solid aerobic run.",
  model: "gpt-oss:20b",
  promptVersion: 1,
  inputHash: "abc",
};

describe("insights", () => {
  it("saves, replaces and deletes one insight per scope and ref", () => {
    const db = createDb(":memory:");
    expect(getInsight("activity", "42", db)).toBeNull();

    saveInsight(insight, db);
    expect(getInsight("activity", "42", db)).toMatchObject({ content: "Solid aerobic run.", inputHash: "abc" });

    saveInsight({ ...insight, content: "Regenerated.", inputHash: "def" }, db);
    expect(getInsight("activity", "42", db)).toMatchObject({ content: "Regenerated.", inputHash: "def" });
    expect(getInsight("week", "42", db)).toBeNull();

    deleteInsight("activity", "42", db);
    expect(getInsight("activity", "42", db)).toBeNull();
  });
});
