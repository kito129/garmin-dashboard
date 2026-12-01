import { z } from "zod";
import { readQuery, route } from "@/app/api/_lib/http";
import { DATE } from "@/lib/contract/plans";
import { bestEfforts } from "@/lib/queries/best-efforts";

export const GET = route(async (request) => {
  const params = readQuery(request, z.object({ from: DATE.optional(), to: DATE }));
  return Response.json(bestEfforts(params));
});
