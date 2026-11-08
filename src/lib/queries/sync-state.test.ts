import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { getState, setState } from "./sync-state";

describe("sync state", () => {
  it("setState overwrites and getState reads back", () => {
    const db = createDb(":memory:");
    expect(getState(db, "k")).toBeNull();
    setState(db, "k", "a");
    setState(db, "k", "b");
    expect(getState(db, "k")).toBe("b");
  });
});
