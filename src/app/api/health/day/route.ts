import { z } from "zod";
import { GarminApiError, garmin, unwrap } from "@/lib/garmin/client";
import { readQuery, route } from "@/app/api/_lib/http";
import { DATE_RE } from "@/lib/dates";

// Intraday data for one day, read live from Garmin (it is only needed when someone opens a day).
export const GET = route(async (request) => {
  const { date } = readQuery(request, z.object({ date: z.string().regex(DATE_RE, "must be YYYY-MM-DD") }));

  try {
    const [heart, hrv] = await Promise.all([
      unwrap(garmin().GET("/wellness-service/wellness/dailyHeartRate", { params: { query: { date } } })),
      unwrap(garmin().GET("/hrv-service/hrv/{calendarDate}", { params: { path: { calendarDate: date } } })).catch(
        () => null,
      ),
    ]);
    return Response.json({
      date,
      restingHr: heart.restingHeartRate ?? null,
      heartRate: (heart.heartRateValues ?? []).filter((p) => p?.[1] != null),
      hrv: (hrv?.hrvReadings ?? []).map((r) => ({ time: r.readingTimeGMT, value: r.hrvValue })),
    });
  } catch (error) {
    const status = error instanceof GarminApiError ? error.status : 500;
    return Response.json({ error: String(error) }, { status: status >= 400 ? status : 502 });
  }
});
