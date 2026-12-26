import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import type { Sport } from "@/lib/metrics/sport";
import type { Split } from "@/lib/metrics/splits";
import { barAxisMin, splitBarSpec, splitBarsOption, type SplitBarMetric } from "./splits-bars";

const specOf = (metric: SplitBarMetric, sport: Sport) => {
  const spec = splitBarSpec(metric, sport);
  if (!spec) throw new Error(`no ${metric} bars for ${sport}`);
  return spec;
};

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
    const spec = specOf("pace", "running");
    const s = split(1, { avgSpeedMps: 1000 / 330 });
    expect(spec.value(s)).toBeCloseTo((1000 / 330) * 3.6);
    expect(spec.label(s)).toBe("5:30 /km");
    expect(spec.name).toBe("Pace");
  });

  it("labels cycling as speed", () => {
    const spec = specOf("pace", "cycling");
    expect(spec.name).toBe("Speed");
    expect(spec.label(split(1, { avgSpeedMps: 10 }))).toBe("36.0 km/h");
  });

  it("uses the metric's own unit for heart rate, power and cadence", () => {
    expect(specOf("hr", "running").label(split(1))).toBe("150 bpm");
    expect(specOf("power", "running").label(split(1))).toBe("250 W");
    expect(specOf("cadence", "running").label(split(1))).toBe("170 spm");
    expect(specOf("cadence", "cycling").label(split(1))).toBe("170 rpm");
  });

  it("has no value, and a dash label, for a split without data", () => {
    const empty = split(1, { avgHr: null });
    expect(specOf("hr", "running").value(empty)).toBeNull();
    expect(specOf("hr", "running").label(empty)).toBe("–");
  });

  it("has no bars for a metric the sport does not record", () => {
    expect(splitBarSpec("cadence", "racket")).toBeNull();
  });

  it("labels a swim lap as pace per 100 m, per lap", () => {
    const spec = specOf("pace", "swimming");
    expect(spec.name).toBe("Pace");
    expect(spec.caption).toContain("per lap");
    expect(spec.label(split(1, { avgSpeedMps: 100 / 120 }))).toBe("2:00 /100m");
    expect(spec.value(split(1, { avgSpeedMps: 1 }))).toBeCloseTo(3.6);
  });

  describe("average", () => {
    it("weights the full splits by duration and leaves the partial one out", () => {
      const splits = [
        split(1, { avgHr: 140, durationS: 300 }),
        split(2, { avgHr: 160, durationS: 100 }),
        split(3, { avgHr: 200, durationS: 50, partial: true }),
      ];
      expect(specOf("hr", "running").average(splits)).toEqual({ value: 145, label: "145 bpm" });
    });

    it("skips splits without a value", () => {
      const splits = [split(1, { avgPower: null }), split(2, { avgPower: 200 })];
      expect(specOf("power", "running").average(splits)?.value).toBe(200);
    });

    it("is null when no full split has a value", () => {
      expect(specOf("cadence", "running").average([split(1, { avgCadence: null })])).toBeNull();
      expect(specOf("hr", "running").average([split(1, { partial: true })])).toBeNull();
      expect(specOf("hr", "running").average([])).toBeNull();
    });

    it("reports the pace of the full splits for the pace bars", () => {
      const splits = [split(1), split(2), split(3, { avgSpeedMps: 1, partial: true })];
      const average = specOf("pace", "running").average(splits);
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

  it("describes a swim lap in meters, with the pace gap per 100 m", () => {
    // 2:00 and 2:10 per 100 m; the average of the two is 2:05.
    const splits = [
      split(1, { distanceM: 100, durationS: 120, avgSpeedMps: 100 / 120, startM: 0, endM: 100 }),
      split(3, { distanceM: 100, durationS: 130, avgSpeedMps: 100 / 130, startM: 100, endM: 200 }),
    ];
    const option = splitBarsOption({ splits, sport: "swimming", metric: "pace", palette });
    const tooltip = option.tooltip as { formatter: (p: unknown) => string };
    const text = tooltip.formatter({ dataIndex: 1 });
    expect(text).toContain("Lap 3 · 100 – 200 m");
    expect(text).toContain("+5s vs average");
    expect(bars(option).map((d) => d.value)).toEqual([3, (100 / 130) * 3.6]);
  });
});

describe("splitBarsOption touch", () => {
  const splits = [split(1), split(2), split(3)];
  const tooltip = (touch?: boolean) =>
    splitBarsOption({ splits, sport: "running", metric: "pace", palette: CHART_PALETTES.light, touch })
      .tooltip as Record<string, unknown>;

  it("pins the tooltip inside the chart on a touch screen only", () => {
    expect(tooltip().alwaysShowContent).toBeUndefined();
    expect(tooltip(true).alwaysShowContent).toBe(true);
    expect(tooltip(true).confine).toBe(true);
  });
});
