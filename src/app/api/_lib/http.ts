import type { z } from "zod";
import { describeAiError } from "@/lib/ai/errors";

// Reads a JSON body and checks it against a schema. On failure, returns the 400 response to send.
export async function readBody<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<{ data: z.infer<S> } | { response: Response }> {
  const body = await request.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (parsed.success) return { data: parsed.data };
  const issue = parsed.error.issues[0];
  const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
  return { response: Response.json({ error: `${where}${issue?.message ?? "Invalid request"}` }, { status: 400 }) };
}

export const badRequest = (error: string) => Response.json({ error }, { status: 400 });

export const busy = (label?: string) =>
  Response.json({ error: `The coach is busy: ${label ?? "another AI job"}`, code: "busy" }, { status: 409 });

export const notFound = (what: string) => Response.json({ error: `${what} not found` }, { status: 404 });

export const idParam = (value: string) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// The numeric [id] of a route, or 0 (which matches no row) when it is not a positive integer.
export const routeId = async (ctx: { params: Promise<{ id: string }> }) => idParam((await ctx.params).id) ?? 0;

// A file the browser saves instead of showing.
export const download = (body: Uint8Array | string, name: string, type: string) =>
  new Response(typeof body === "string" ? body : new Uint8Array(body), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });

// Preflight failures are answered as JSON before any stream starts.
export function aiErrorResponse(error: unknown, model?: string): Response {
  const info = describeAiError(error, model);
  const status = info.code === "busy" ? 409 : info.code === "unknown" ? 502 : 503;
  return Response.json({ error: info.message, code: info.code, hint: info.hint }, { status });
}
