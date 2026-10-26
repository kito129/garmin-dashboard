import { zipSync } from "fflate";
import type { NextRequest } from "next/server";
import { addDays } from "@/lib/dates";
import { download, idParam, notFound } from "@/lib/http";
import { periodStart } from "@/lib/metrics/load";
import { planIsTrail } from "@/lib/queries/plan-builder";
import { getPlan, listWorkouts } from "@/lib/queries/plans";
import { encodeWorkout, workoutFileName } from "@/lib/training/fit-export";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Every workout of a week that a watch can follow, as one zip of FIT files for GARMIN/NewFiles.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/week/fit">) {
  const id = idParam((await ctx.params).id) ?? 0;
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const trail = planIsTrail(plan);
  const start = request.nextUrl.searchParams.get("start") ?? "";
  if (!DATE.test(start)) return Response.json({ error: "start must be YYYY-MM-DD" }, { status: 400 });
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
