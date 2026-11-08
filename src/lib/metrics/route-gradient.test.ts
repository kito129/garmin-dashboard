import { describe, expect, it } from "vitest";
import {
  coordsBetween,
  defaultRouteView,
  gradientExpression,
  gradientStops,
  nearestSample,
  routePoints,
} from "./route-gradient";

// Along the equator 0.001° of longitude is about 111 m.
const lat = [0, 0, null, 0, 0];
const lon = [0, 0.001, null, 0.002, 0.003];

describe("routePoints", () => {
  const points = routePoints(lat, lon);

  it("skips samples without a fix but remembers where each coordinate came from", () => {
    expect(points.coords).toEqual([
      [0, 0],
      [0.001, 0],
      [0.002, 0],
      [0.003, 0],
    ]);
    expect(points.index).toEqual([0, 1, 3, 4]);
  });

  it("measures the polyline itself", () => {
    expect(points.cum[0]).toBe(0);
    expect(points.cum[3]).toBeCloseTo(333.6, 0);
  });
});

describe("gradientStops", () => {
  const points = routePoints(lat, lon);
  const domain = { min: 100, max: 200 };

  it("places a stop per stretch, in ascending order, normalized to the domain", () => {
    const stops = gradientStops(points, [100, 150, 999, 200, 200], domain, { buckets: 4 });
    expect(stops.map(([p]) => p)).toEqual([0.125, 0.375, 0.625, 0.875]);
    expect(stops.map(([, t]) => t)).toEqual([0, 0.5, 1, 1]);
  });

  it("reads values by sample index, not by coordinate position", () => {
    // Sample 2 has no fix: its 999 must not leak into the stretch of sample 3.
    const [, , third] = gradientStops(points, [100, 150, 999, 150, 150], domain, { buckets: 4 });
    expect(third[1]).toBe(0.5);
  });

  it("clamps values outside the domain and flips the ramp for lower-is-better metrics", () => {
    const stops = gradientStops(points, [50, 50, null, 300, 300], domain, { buckets: 4, inverse: true });
    expect(stops.map(([, t]) => t)).toEqual([1, 1, 0, 0]);
  });

  it("leaves a stretch without values null", () => {
    const stops = gradientStops(points, [100, null, null, 200, 200], domain, { buckets: 4 });
    expect(stops[1][1]).toBeNull();
  });

  it("skips stretches with no coordinate, so the line blends across a GPS gap", () => {
    const gap = routePoints([0, 0, 0], [0, 0.001, 0.01]);
    const stops = gradientStops(gap, [100, 150, 200], domain, { buckets: 10 });
    expect(stops.map(([p]) => p)).toEqual([0.05, 0.15, 0.95]);
  });

  it("is empty for a route that never moves", () => {
    expect(gradientStops(routePoints([1, 1], [2, 2]), [100, 200], domain)).toEqual([]);
  });
});

describe("gradientExpression", () => {
  it("interpolates over line-progress, with the missing color where there is no value", () => {
    expect(
      gradientExpression(
        [
          [0.25, 0],
          [0.75, null],
        ],
        ["#000000", "#ffffff"],
        "#888888",
      ),
    ).toEqual(["interpolate", ["linear"], ["line-progress"], 0.25, "#000000", 0.75, "#888888"]);
  });

  it("is null without stops", () => {
    expect(gradientExpression([], ["#000000"], "#888888")).toBeNull();
  });
});

describe("nearestSample and coordsBetween", () => {
  const points = routePoints(lat, lon);

  it("finds the stream sample nearest to a map position", () => {
    expect(nearestSample(points, 0.0021, 0.0001)).toBe(3);
    expect(nearestSample(routePoints([], []), 0, 0)).toBeNull();
  });

  it("returns the coordinates between two samples", () => {
    expect(coordsBetween(points, 1, 3)).toEqual([
      [0.001, 0],
      [0.002, 0],
    ]);
  });
});

describe("defaultRouteView", () => {
  it("colors a run by pace and a ride by speed, flat", () => {
    expect(defaultRouteView("running", "running", ["pace", "hr"])).toEqual({ colorBy: "pace", terrain: false });
    expect(defaultRouteView("cycling", "road_biking", ["speed", "power"])).toEqual({
      colorBy: "speed",
      terrain: false,
    });
  });

  it("opens hikes, trail runs and mountain rides in 3D", () => {
    expect(defaultRouteView("hiking", "hiking", ["pace", "alt"])).toEqual({ colorBy: "alt", terrain: true });
    expect(defaultRouteView("running", "trail_running", ["pace"]).terrain).toBe(true);
    expect(defaultRouteView("cycling", "mountain_biking", ["speed"]).terrain).toBe(true);
  });

  it("falls back to heart rate, then to any metric, then to the plain line", () => {
    expect(defaultRouteView("other", "kayaking", ["speed", "hr"]).colorBy).toBe("hr");
    expect(defaultRouteView("running", "running", ["hr"]).colorBy).toBe("hr");
    expect(defaultRouteView("other", "kayaking", ["speed"]).colorBy).toBe("speed");
    expect(defaultRouteView("other", "kayaking", []).colorBy).toBe("plain");
  });
});
