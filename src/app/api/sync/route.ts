import { HttpError, readBody, route } from "@/app/api/_lib/http";
import { syncInput } from "@/lib/contract/sync";
import { getSyncStatus, startSync } from "@/lib/sync/run";

export const GET = route(async () => Response.json(getSyncStatus()));

export const POST = route(async (request) => {
  const body = await readBody(request, syncInput);
  if ("response" in body) return body.response;
  const { started } = startSync({ full: body.data.full === true });
  if (!started) throw new HttpError(409, "A sync is already running", "busy");
  return Response.json({ started, ...getSyncStatus() }, { status: 202 });
});
