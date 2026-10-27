import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import type { Split } from "@/lib/metrics/splits";
import { barAxisMin, splitBarSpec, splitBarsOption } from "./splits-bars";

const split = (index: number, over: Partial<Split> = {}): Split => ({
  index,
  startM: (index - 1) * 1000,
  endM: index * 1000,
  distanceM: 1000,
  durationS: 330,
  avgSpeedMps: 1000 / 330,
  avgHr: 150,
  avgPower: 250,
  avgCadence: 170,
  elevGainM: 10,
  elevLossM: 4,
  partial: false,
  ...over,
});

describe("splitBarSpec", () => {
  it("measures pace in km/h but labels it as pace on foot", () => {
    const spec = splitBarSpec("pace", "running");
    const s = split(1, { avgSpeedMps: 1000 / 330 });
    expect(spec.value(s)).toBeCloseTo((1000 / 330) * 3.6);
    expect(spec.label(s)).toBe("5:30 /km");
    expect(spec.name).toBe("Pace");
  });

  it("labels cycling as speed", () => {
    const spec = splitBarSpec("pace", "cycling");
    expect(spec.name).toBe("Speed");
    expect(spec.label(split(1, { avgSpeedMps: 10 }))).toBe("36.0 km/h");
  });

  it("uses the metric's own unit for heart rate, power and cadence", () => {
    expect(splitBarSpec("hr", "running").label(split(1))).toBe("150 bpm");
    expect(splitBarSpec("power", "running").label(split(1))).toBe("250 W");
    expect(splitBarSpec("cadence", "running").label(split(1))).toBe("170 spm");
    expect(splitBarSpec("cadence", "cycling").label(split(1))).toBe("170 rpm");
  });

  it("has no value, and a dash label, for a split without data", () => {
    const empty = split(1, { avgHr: null });
    expect(splitBarSpec("hr", "running").value(empty)).toBeNull();
    expect(splitBarSpec("hr", "running").label(empty)).toBe("–");
  });

  it("colors every metric with its own palette color", () => {
    for (const palette of Object.values(CHART_PALETTES)) {
      expect(splitBarSpec("pace", "running").color(palette)).toBe(palette.metric.speed);
      expect(splitBarSpec("hr", "running").color(palette)).toBe(palette.metric.hr);
      expect(splitBarSpec("power", "running").color(palette)).toBe(palette.metric.power);
      expect(splitBarSpec("cadence", "running").color(palette)).toBe(palette.metric.cadence);
    }
  });

  describe("average", () => {
    it("weights the full splits by duration and leaves the partial one out", () => {
      const splits = [
        split(1, { avgHr: 140, durationS: 300 }),
        split(2, { avgHr: 160, durationS: 100 }),
        split(3, { avgHr: 200, durationS: 50, partial: true }),
      ];
      expect(splitBarSpec("hr", "running").average(splits)).toEqual({ value: 145, label: "145 bpm" });
    });

    it("skips splits without a value", () => {
      const splits = [split(1, { avgPower: null }), split(2, { avgPower: 200 })];
      expect(splitBarSpec("power", "running").average(splits)?.value).toBe(200);
    });

    it("is null when no full split has a value", () => {
      expect(splitBarSpec("cadence", "running").average([split(1, { avgCadence: null })])).toBeNull();
      expect(splitBarSpec("hr", "running").average([split(1, { partial: true })])).toBeNull();
      expect(splitBarSpec("hr", "running").average([])).toBeNull();
    });

    it("reports the pace of the full splits for the pace bars", () => {
      const splits = [split(1), split(2), split(3, { avgSpeedMps: 1, partial: true })];
      const average = splitBarSpec("pace", "running").average(splits);
      expect(average?.label).toBe("5:30 /km");
      expect(average?.value).toBeCloseTo((1000 / 330) * 3.6);
    });
  });
});

describe("barAxisMin", () => {
  it("starts the bars 20% below the smallest value so small differences stay visible", () => {
    expect(barAxisMin([160, 165, 170])).toBe(128);
    expect(barAxisMin([10.9, 11.3])).toBe(8);
  });

  it("falls back to zero without values", () => {
    expect(barAxisMin([])).toBe(0);
  });
});

describe("splitBarsOption", () => {
  const palette = CHART_PALETTES.light;
  type Bar = { value: number; itemStyle: { color: string; opacity: number } };
  const bars = (option: ReturnType<typeof splitBarsOption>) => (option.series as { data: Bar[] }[])[0].data;

  it("draws one bar per split in the metric color", () => {
    const splits = [split(1), split(2, { avgCadence: 160 })];
    const option = splitBarsOption({ splits, sport: "running", metric: "cadence", palette });
    expect(bars(option).map((d) => d.value)).toEqual([170, 160]);
    expect(bars(option)[0].itemStyle.color).toBe(palette.metric.cadence);
  });

  it("gives a split without a value a zero-length bar at the axis minimum", () => {
    const splits = [split(1, { avgPower: 200 }), split(2, { avgPower: null })];
    const option = splitBarsOption({ splits, sport: "running", metric: "power", palette });
    const axisMin = (option.xAxis as { min: number }).min;
    expect(axisMin).toBe(160);
    expect(bars(option)[1].value).toBe(axisMin);
  });

  it("fades a partial split", () => {
    const splits = [split(1), split(2, { partial: true })];
    const data = bars(splitBarsOption({ splits, sport: "running", metric: "hr", palette }));
    expect(data.map((d) => d.itemStyle.opacity)).toEqual([1, 0.45]);
  });
});
