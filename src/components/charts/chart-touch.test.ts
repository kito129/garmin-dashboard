import { describe, expect, it } from "vitest";
import { touchOptions } from "./chart-touch";

describe("touchOptions", () => {
  it("touchOptions lets the page scroll and keeps the tooltip inside", () => {
    const { dataZoomInside, tooltip } = touchOptions();
    expect(dataZoomInside.preventDefaultMouseMove).toBe(false);
    expect(tooltip).toMatchObject({ confine: true, alwaysShowContent: true });
  });

  it("leaves one finger for the crosshair, so only a pinch moves the zoom window", () => {
    expect(touchOptions().dataZoomInside.moveOnMouseMove).toBe(false);
  });
});
