import { z } from "zod";
import { readQuery, route } from "@/app/api/_lib/http";
import { DATE_RE } from "@/lib/dates";
import { GarminApiError } from "@/lib/garmin/client";
import { dayDetail } from "@/lib/garmin/day";

export const GET = route(async (request) => {
  const { date } = readQuery(request, z.object({ date: z.string().regex(DATE_RE, "must be YYYY-MM-DD") }));
  try {
    return Response.json(await dayDetail(date));
  } catch (error) {
    if (!(error instanceof GarminApiError)) throw error;
    const status = error.status;
    return Response.json({ error: String(error) }, { status: status >= 400 ? status : 502 });
  }
});
