import { z } from "zod";
import { readBody, route } from "@/app/api/_lib/http";
import { getSyncStatus, startSync } from "@/lib/sync/run";

// A missing or unreadable body is a normal sync.
const syncBody = z.object({ full: z.boolean().optional() }).default({});

export const GET = route(async () => Response.json(getSyncStatus()));

export const POST = route(async (request) => {
  const body = await readBody(request, syncBody);
  if ("response" in body) return body.response;
  const { started } = startSync({ full: body.data.full === true });
  return Response.json({ started, ...getSyncStatus() }, { status: started ? 202 : 409 });
});
