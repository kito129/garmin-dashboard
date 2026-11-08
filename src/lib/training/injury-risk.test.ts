import { describe, expect, it } from "vitest";
import {
  assessRisk,
  cadenceTrend,
  descentLoad,
  hardShare,
  loadRatio,
  monotony,
  nextRunLimit,
  painLevel,
  RETURN_RUN_MIN,
  type RiskActivity,
  type RiskInjury,
  runCapMinutes,
  runSpikes,
} from "./injury-risk";

let id = 0;
const run = (date: string, km: number, over: Partial<RiskActivity> = {}): RiskActivity => ({
  id: ++id,
  startLocal: `${date} 18:00:00`,
  sport: "running",
  typeKey: "running",
  distanceM: km * 1000,
  durationS: km * 360,
  movingS: km * 360,
  elevLossM: 100,
  avgCadence: 164,
  trainingLoad: km * 8,
  ...over,
});

// The runs before the left knee (iliotibial band) problem, from the production data (Aug 2026).
const AUGUST: RiskActivity[] = [
  run("2026-08-01", 13.5, { elevLossM: 241, avgCadence: 163 }),
  run("2026-08-06", 7.1, { elevLossM: 375, avgCadence: 143, typeKey: "trail_running" }),
  run("2026-08-16", 16.0, { elevLossM: 242, avgCadence: 157 }),
  run("2026-08-21", 7.7, { elevLossM: 131, avgCadence: 167 }),
  run("2026-08-22", 12.0, { elevLossM: 214, avgCadence: 160 }),
  run("2026-08-27", 11.7, { elevLossM: 192, avgCadence: 167 }),
  run("2026-08-30", 25.5, { elevLossM: 546, avgCadence: 164 }), // Sgamelaa
];
const ITBS: RiskInjury = {
  id: 1,
  area: "knee",
  side: "left",
  kind: "iliotibial band syndrome",
  startDate: "2026-08-30",
  endDate: null,
  status: "returning",
};

describe("runSpikes", () => {
  it("shows Sgamelaa as a spike on the longest run of the 30 days before (+59%)", () => {
    const sgamelaa = runSpikes(AUGUST).find((s) => s.date === "2026-08-30")!;
    expect(sgamelaa.longest30M).toBe(16_000);
    expect(sgamelaa.increase).toBeCloseTo(0.594, 2);
    expect(sgamelaa.level).toBe("watch"); // moderate: 30-100%
  });

  it("has nothing to compare the first run after a long break with", () => {
    const after = runSpikes([run("2026-09-10", 5.4), run("2026-10-22", 7.5)]).find((s) => s.date === "2026-10-22")!;
    expect(after.longest30M).toBeNull();
    expect(after.level).toBe("ok");
  });

  it("is stricter while returning from an injury", () => {
    const acts = [run("2026-11-01", 10), run("2026-11-08", 10.8)];
    expect(runSpikes(acts).at(-1)!.level).toBe("ok"); // +8% is within the normal 10%
    expect(runSpikes(acts, { spikeWatch: 0.05, spikeHigh: 0.1 }).at(-1)!.level).toBe("watch");
    expect(
      runSpikes([run("2026-11-01", 10), run("2026-11-08", 12)], { spikeWatch: 0.05, spikeHigh: 0.1 }).at(-1)!.level,
    ).toBe("high");
  });

  it("ignores e-bike rides and other sports", () => {
    expect(
      runSpikes([{ ...run("2026-11-01", 60), sport: "cycling" }, run("2026-11-08", 5)]).at(-1)!.longest30M,
    ).toBeNull();
  });
});

describe("nextRunLimit", () => {
  it("is the longest run of the 30 days plus the allowed increase", () => {
    expect(nextRunLimit([run("2026-11-01", 10), run("2026-11-05", 6)], "2026-11-08", 0.1)).toEqual({
      longest30M: 10_000,
      maxM: 11_000,
    });
    expect(nextRunLimit([run("2026-09-01", 10)], "2026-11-08", 0.1)).toEqual({ longest30M: null, maxM: null });
  });
});

describe("load measures", () => {
  it("compares the last 7 days with the weekly average of the last 28", () => {
    const acts = [run("2026-10-14", 10), run("2026-10-21", 10), run("2026-10-28", 10), run("2026-11-04", 20)];
    const r = loadRatio(acts, "2026-11-07");
    expect(r.acute).toBe(160);
    expect(r.ratio).toBeCloseTo(160 / ((80 * 3 + 160) / 4), 5);
  });

  it("calls a week of identical days monotonous, and a varied one not", () => {
    const same = Array.from({ length: 7 }, (_, i) => run(`2026-11-0${i + 1}`, 8));
    const varied = [run("2026-11-02", 5), run("2026-11-04", 15), run("2026-11-06", 8)];
    expect(monotony(same, "2026-11-07").monotony).toBeNull(); // no spread at all: undefined, not infinite
    expect(monotony(varied, "2026-11-07").monotony!).toBeLessThan(1.5);
  });

  it("compares the last week's downhill metres with the usual week", () => {
    const acts = [
      run("2026-10-10", 10, { elevLossM: 200 }),
      run("2026-10-20", 10, { elevLossM: 200 }),
      run("2026-11-05", 10, { elevLossM: 500 }),
    ];
    const d = descentLoad(acts, "2026-11-07");
    expect(d.weekM).toBe(500);
    expect(d.usualWeekM).toBe(100);
    expect(d.ratio).toBe(5);
  });

  it("notices a drop in cadence", () => {
    const acts = [
      run("2026-09-20", 8, { avgCadence: 168 }),
      run("2026-10-05", 8, { avgCadence: 168 }),
      run("2026-11-02", 8, { avgCadence: 158 }),
    ];
    expect(cadenceTrend(acts, "2026-11-07").change).toBeCloseTo(158 / 168 - 1, 5);
  });

  it("measures easy runs done hard from zone time", () => {
    const hard = run("2026-11-06", 7, { zoneS: [0, 120, 780, 1380, 0] });
    expect(hardShare([hard], "2026-11-08")).toBeCloseTo(1380 / 2280, 3);
    expect(hardShare([run("2026-11-06", 7)], "2026-11-08")).toBeNull();
  });
});

describe("painLevel", () => {
  const p = (date: string, during: number | null, nextMorning: number | null) => ({
    injuryId: 1,
    date,
    during,
    nextMorning,
  });
  it("follows the 2 and 4 out of 10 rules and rising pain", () => {
    expect(painLevel([p("2026-11-01", 1, 2)]).level).toBe("ok");
    expect(painLevel([p("2026-11-01", 3, 1)]).level).toBe("watch");
    expect(painLevel([p("2026-11-01", 5, 2)]).level).toBe("high");
    expect(painLevel([p("2026-10-30", 3, 2), p("2026-11-01", 4, 4)]).level).toBe("high");
    expect(painLevel([]).level).toBe("ok");
  });
});

describe("assessRisk", () => {
  it("holds tighter limits while returning and gives the limit for the next run", () => {
    const today = "2026-09-02";
    const calm = assessRisk({ activities: AUGUST, injuries: [], pain: [], today });
    const returning = assessRisk({
      activities: AUGUST,
      injuries: [ITBS],
      pain: [{ injuryId: 1, date: "2026-09-01", during: 4, nextMorning: 3 }],
      today,
    });
    expect(calm.injury).toBeNull();
    expect(returning.injury?.kind).toMatch(/iliotibial/);
    expect(returning.signals.find((s) => s.code === "spike")!.level).toBe("high"); // +59% when only +10% is allowed
    expect(returning.signals.find((s) => s.code === "pain")!.level).toBe("watch");
    expect(returning.level).toBe("high");
    expect(returning.limits.longest30M).toBe(25_500);
    expect(returning.limits.maxNextRunM).toBeCloseTo(28_050, 0);
  });

  it("only asks for care on the ratios after a break, and measures the descent against a wider baseline", () => {
    // Back on 22 Oct after six weeks: two runs, then a week of four.
    const back = [
      ...AUGUST,
      run("2026-10-22", 7.5, { elevLossM: 45 }),
      run("2026-10-27", 6, { elevLossM: 42 }),
      run("2026-11-03", 6, { elevLossM: 42 }),
      run("2026-11-06", 7.3, { elevLossM: 49 }),
    ];
    const r = assessRisk({ activities: back, injuries: [ITBS], pain: [], today: "2026-11-08" });
    expect(r.signals.find((s) => s.code === "run-load-ratio")!.level).not.toBe("high");
    expect(r.signals.find((s) => s.code === "run-load-ratio")!.note).toMatch(/inflated/);
    expect(r.signals.find((s) => s.code === "descent")!.level).toBe("ok");
    expect(r.limits.maxWeekDescentM!).toBeGreaterThan(100);
  });

  it("is quiet for steady, easy running", () => {
    const steady = [
      "2026-10-12",
      "2026-10-15",
      "2026-10-19",
      "2026-10-22",
      "2026-10-26",
      "2026-10-29",
      "2026-11-02",
      "2026-11-05",
    ].map((d, i) => run(d, i % 3 === 0 ? 10 : 6));
    const r = assessRisk({ activities: steady, injuries: [], pain: [], today: "2026-11-06" });
    expect(r.level).toBe("ok");
  });
});

describe("runCapMinutes", () => {
  it("is 10% over the longest run of the last 30 days, and a short run after a longer break", () => {
    expect(
      runCapMinutes(
        [run("2026-11-01", 10, { durationS: 3600 }), run("2026-11-05", 6, { durationS: 2000 })],
        "2026-11-08",
      ),
    ).toBe(66);
    expect(runCapMinutes([run("2026-09-10", 5.4)], "2026-11-08")).toBe(RETURN_RUN_MIN);
  });
});
