import type { NextRequest } from "next/server";
import { badRequest, readBody } from "@/app/api/_lib/http";
import { createInjury, injuryOverview } from "@/lib/queries/injuries";
import { injuryInput } from "@/lib/training/injury-schemas";
import { DATE_RE, todayLocal } from "@/lib/dates";

// Injuries with their pain logs and the risk signals. `today` comes from the browser.
export async function GET(request: NextRequest) {
  const today = request.nextUrl.searchParams.get("today") ?? todayLocal();
  if (!DATE_RE.test(today)) return badRequest("Dates must be YYYY-MM-DD");
  return Response.json(injuryOverview(today));
}

export async function POST(request: Request) {
  const body = await readBody(request, injuryInput);
  if ("response" in body) return body.response;
  return Response.json(createInjury(body.data), { status: 201 });
}
