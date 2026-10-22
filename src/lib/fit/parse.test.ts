import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildFit, start } from "./fixture";
import { decodeStreams, encodeStreams, parseFit } from "./parse";

describe("parseFit", () => {
  it("builds aligned streams with degrees, rounded values and gaps as null", () => {
    const parsed = parseFit(buildFit("running"));

    expect(parsed.sport).toBe("running");
    expect(parsed.streams.t).toEqual([0, 1, 2, 3, 4]);
    expect(parsed.streams.hr).toEqual([140, 141, null, 143, 144]);
    expect(parsed.streams.lat![0]).toBeCloseTo(45.5, 5);
    expect(parsed.streams.lon![4]).toBeCloseTo(8.254, 5);
    expect(parsed.streams.alt).toEqual([250, 251, 252, 253, 254]);
    expect(parsed.streams.power).toEqual([250, 250, 250, 250, 250]);
    expect(parsed.streams.vo).toBeUndefined();
  });

  it("converts running cadence from strides to steps per minute, but not cycling", () => {
    expect(parseFit(buildFit("running")).streams.cadence![0]).toBe(160);
    expect(parseFit(buildFit("cycling")).streams.cadence![0]).toBe(80);
  });

  it("returns session and laps as plain JSON with dates as epoch ms", () => {
    const parsed = parseFit(buildFit("running"));

    expect(parsed.laps).toHaveLength(1);
    expect(parsed.laps[0].totalDistance).toBe(12);
    expect(parsed.laps[0].startTime).toBe(start.getTime());
    expect(parsed.session?.numLaps).toBe(1);
    expect(parsed.timeInZone).toEqual([]);
  });

  it("reads the .fit from the zip Garmin serves", () => {
    const zip = zipSync({ "123_ACTIVITY.fit": buildFit("running") });
    expect(parseFit(zip).streams.t).toHaveLength(5);
  });

  it("rejects data that is neither a FIT file nor a zip with one", () => {
    expect(() => parseFit(new Uint8Array(64))).toThrow();
    expect(() => parseFit(zipSync({ "notes.txt": new Uint8Array([1, 2, 3]) }))).toThrow(/\.fit/);
  });
});

describe("stream encoding", () => {
  it("round-trips through gzip", () => {
    const streams = parseFit(buildFit("running")).streams;
    expect(decodeStreams(encodeStreams(streams))).toEqual(streams);
  });
});
