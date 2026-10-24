import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, GRID_COLS, nextId, sanitizeLayout } from "./dashboard-layout";

describe("DEFAULT_LAYOUT", () => {
  it("fits the grid without overlapping widgets", () => {
    const cells = new Set<string>();
    for (const it of DEFAULT_LAYOUT) {
      expect(it.x + it.w).toBeLessThanOrEqual(GRID_COLS);
      for (let x = it.x; x < it.x + it.w; x++) {
        for (let y = it.y; y < it.y + it.h; y++) {
          const cell = `${x},${y}`;
          expect(cells.has(cell), `${it.i} overlaps at ${cell}`).toBe(false);
          cells.add(cell);
        }
      }
    }
  });
});

describe("sanitizeLayout", () => {
  it("keeps valid items and clamps them to the grid and minimum size", () => {
    expect(sanitizeLayout([{ i: "hrv", type: "hrv", x: 10, y: 0, w: 1, h: 1 }])).toEqual([
      { i: "hrv", type: "hrv", x: 8, y: 0, w: 4, h: 4 },
    ]);
  });

  it("drops unknown types, malformed values and duplicate ids", () => {
    expect(
      sanitizeLayout([
        { i: "a", type: "nope", x: 0, y: 0, w: 4, h: 4 },
        { i: "b", type: "hrv", x: -1, y: 0, w: 4, h: 4 },
        { i: "c", type: "hrv", x: 0, y: 0, w: "4", h: 4 },
        { i: "d", type: "sleep", x: 0, y: 0, w: 6, h: 5 },
        { i: "d", type: "sleep", x: 6, y: 0, w: 6, h: 5 },
        "junk",
      ]),
    ).toEqual([{ i: "d", type: "sleep", x: 0, y: 0, w: 6, h: 5 }]);
    expect(sanitizeLayout({ items: [] })).toBeNull();
  });
});

describe("nextId", () => {
  it("numbers extra instances of the same widget", () => {
    expect(nextId([], "hrv")).toBe("hrv");
    expect(nextId([{ i: "hrv", type: "hrv", x: 0, y: 0, w: 4, h: 4 }], "hrv")).toBe("hrv-2");
  });

  it("keeps the training plan widgets", () => {
    const layout = sanitizeLayout([
      { i: "nextWorkout", type: "nextWorkout", x: 0, y: 0, w: 4, h: 4 },
      { i: "planWeek", type: "planWeek", x: 4, y: 0, w: 6, h: 4 },
    ]);
    expect(layout?.map((item) => item.type)).toEqual(["nextWorkout", "planWeek"]);
  });
});
