import { format, subDays } from "date-fns";
import { badRequest } from "@/app/api/_lib/http";
import { DATE_RE } from "@/lib/dates";
import { healthRange } from "@/lib/queries/health";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const to = params.get("to") ?? format(new Date(), "yyyy-MM-dd");
  const days = Math.min(Math.max(Number(params.get("days")) || 90, 1), 1100);
  const from = params.get("from") ?? format(subDays(new Date(`${to}T12:00:00`), days - 1), "yyyy-MM-dd");
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return badRequest("Dates must be YYYY-MM-DD");
  return Response.json(healthRange(from, to));
}
