import type { DayDetail } from "../contract/health";
import { garmin, unwrap } from "./client";

// Intraday data for one day, read live from Garmin (it is only needed when someone opens a day).
export async function dayDetail(date: string): Promise<DayDetail> {
  const [heart, hrv] = await Promise.all([
    unwrap(garmin().GET("/wellness-service/wellness/dailyHeartRate", { params: { query: { date } } })),
    unwrap(garmin().GET("/hrv-service/hrv/{calendarDate}", { params: { path: { calendarDate: date } } })).catch(
      () => null,
    ),
  ]);
  return {
    date,
    restingHr: heart.restingHeartRate ?? null,
    heartRate: (heart.heartRateValues ?? []).filter((p) => p?.[1] != null) as [number, number][],
    hrv: (hrv?.hrvReadings ?? []).map((r) => ({ time: r.readingTimeGMT, value: r.hrvValue })),
  };
}
