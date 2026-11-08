import { zipSync } from "fflate";
import type { NextRequest } from "next/server";
import { badRequest, download, notFound, routeId } from "@/app/api/_lib/http";
import { periodStart } from "@/lib/metrics/load";
import { planIsTrail } from "@/lib/queries/plan-builder";
import { getPlan, listWorkouts } from "@/lib/queries/plans";
import { encodeWorkout, workoutFileName } from "@/lib/training/fit-export";
import { addDays, DATE_RE } from "@/lib/dates";

// Every workout of a week that a watch can follow, as one zip of FIT files for GARMIN/NewFiles.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/week/fit">) {
  const id = await routeId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const trail = planIsTrail(plan);
  const start = request.nextUrl.searchParams.get("start") ?? "";
  if (!DATE_RE.test(start)) return badRequest("start must be YYYY-MM-DD");
  const from = periodStart(start, "week");
  const files: Record<string, Uint8Array> = {};
  for (const w of listWorkouts(id, { from, to: addDays(from, 6) })) {
    if (w.status === "skipped") continue;
    const bytes = encodeWorkout(w, { trail });
    if (bytes) files[workoutFileName(w).replace(/\.fit$/, `-${w.id}.fit`)] = bytes;
  }
  if (!Object.keys(files).length) return Response.json({ error: "No workouts to export this week" }, { status: 404 });
  return download(zipSync(files), `RRC-week-${from}.zip`, "application/zip");
}
