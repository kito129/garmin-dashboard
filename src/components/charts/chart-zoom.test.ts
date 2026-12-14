import { describe, expect, it } from "vitest";
import { FULL_WINDOW, zoomWindow, type ZoomWindow } from "./chart-zoom";

describe("zoomWindow", () => {
  it("doubles the span around the center when zooming out", () => {
    expect(zoomWindow({ start: 20, end: 40 }, "out")).toEqual({ start: 10, end: 50 });
  });

  it("halves the span around the center when zooming in", () => {
    expect(zoomWindow({ start: 20, end: 40 }, "in")).toEqual({ start: 25, end: 35 });
  });

  it("never widens a window already narrower than the minimum span when zooming in", () => {
    const win = zoomWindow({ start: 50, end: 50.5 }, "in");
    expect(win.end - win.start).toBeLessThanOrEqual(0.5);
  });

  it("keeps the full window when zooming out", () => {
    expect(zoomWindow(FULL_WINDOW, "out")).toEqual({ start: 0, end: 100 });
  });

  it("shifts the widened window back inside at the left edge", () => {
    expect(zoomWindow({ start: 0, end: 10 }, "out")).toEqual({ start: 0, end: 20 });
  });

  it("shifts the widened window back inside at the right edge", () => {
    expect(zoomWindow({ start: 90, end: 100 }, "out")).toEqual({ start: 80, end: 100 });
  });

  it("never narrows below a span of 1", () => {
    let win: ZoomWindow = FULL_WINDOW;
    for (let i = 0; i < 10; i++) {
      win = zoomWindow(win, "in");
      expect(win.end - win.start).toBeGreaterThanOrEqual(1);
    }
    expect(win.end - win.start).toBe(1);
  });
});
