import { format, subDays } from "date-fns";
import { healthRange } from "@/lib/queries/health";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const to = params.get("to") ?? format(new Date(), "yyyy-MM-dd");
  const days = Math.min(Math.max(Number(params.get("days")) || 90, 1), 1100);
  const from = params.get("from") ?? format(subDays(new Date(`${to}T12:00:00`), days - 1), "yyyy-MM-dd");
  if (!DATE.test(from) || !DATE.test(to)) return Response.json({ error: "Dates must be YYYY-MM-DD" }, { status: 400 });
  return Response.json(healthRange(from, to));
}
