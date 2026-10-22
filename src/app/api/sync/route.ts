import { getSyncStatus, startSync } from "@/lib/sync/run";

export async function GET() {
  return Response.json(getSyncStatus());
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { started } = startSync({ full: body?.full === true });
  return Response.json({ started, ...getSyncStatus() }, { status: started ? 202 : 409 });
}
