import { describe, expect, it } from "vitest";
import { readoutAt } from "./stream-readout";

const panels = [
  {
    key: "hr",
    label: "Heart rate",
    color: "#e34948",
    format: (v: number) => `${Math.round(v)} bpm`,
    values: [120, 130.4, null],
  },
  {
    key: "power",
    label: "Power",
    color: "#6250d6",
    format: (v: number) => `${Math.round(v)} W`,
    values: [200, null, 220],
  },
];

describe("readoutAt", () => {
  it("formats every panel at the hovered sample, in panel order", () => {
    expect(readoutAt(panels, 0)).toEqual([
      { key: "hr", label: "Heart rate", color: "#e34948", value: "120 bpm" },
      { key: "power", label: "Power", color: "#6250d6", value: "200 W" },
    ]);
    expect(readoutAt(panels, 1)[0].value).toBe("130 bpm");
  });

  it("has no value when nothing is hovered", () => {
    expect(readoutAt(panels, null).map((c) => c.value)).toEqual([null, null]);
  });

  it("has no value for a sample the metric did not record", () => {
    expect(readoutAt(panels, 1)[1].value).toBeNull();
    expect(readoutAt(panels, 2)[0].value).toBeNull();
  });

  it("has no value past the end of the series", () => {
    expect(readoutAt(panels, 99).map((c) => c.value)).toEqual([null, null]);
  });
});
