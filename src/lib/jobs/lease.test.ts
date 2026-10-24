import { afterEach, describe, expect, it, vi } from "vitest";
import { createDb } from "../db";
import { acquireLease, readLease, releaseLease } from "./lease";

afterEach(() => vi.useRealTimers());

describe("lease", () => {
  it("lets one owner hold it, renew it and release it", () => {
    const db = createDb(":memory:");
    expect(acquireLease(db, "job", "a", { step: 1 }, 60_000)).toBe(true);
    expect(acquireLease(db, "job", "b", { step: 1 }, 60_000)).toBe(false);
    expect(acquireLease(db, "job", "a", { step: 2 }, 60_000)).toBe(true);
    expect(readLease<{ step: number }>(db, "job")).toMatchObject({ owner: "a", step: 2 });
    releaseLease(db, "job", "b"); // not the owner: nothing happens
    expect(readLease(db, "job")).not.toBeNull();
    releaseLease(db, "job", "a");
    expect(readLease(db, "job")).toBeNull();
  });

  it("expires when its owner stops renewing it", () => {
    vi.useFakeTimers();
    const db = createDb(":memory:");
    acquireLease(db, "job", "a", {}, 1_000);
    vi.advanceTimersByTime(1_500);
    expect(readLease(db, "job")).toBeNull();
    expect(acquireLease(db, "job", "b", {}, 1_000)).toBe(true);
  });
});
