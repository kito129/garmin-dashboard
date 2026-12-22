import { SpanStatusCode, trace } from "@opentelemetry/api";
import type { z } from "zod";
import { AiUnavailableError, describeAiError } from "@/lib/ai/errors";
import { log } from "@/lib/log";

// The one JSON error shape every API route answers with.
export type ApiErrorBody = { error: string; code?: string; hint?: string };

// Thrown inside a route() handler to answer with this status and error body.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly hint?: string,
  ) {
    super(message);
  }
}

// Wraps a route handler so a throw becomes the JSON error shape instead of an HTML 500, and logs every 4xx and 5xx.
export function route<C>(
  handler: (request: Request, ctx: C) => Promise<Response> | Response,
): (request: Request, ctx: C) => Promise<Response> {
  return async (request, ctx) => {
    let failure: unknown;
    const response = await answer(handler, request, ctx, (e) => (failure = e));
    if (response.status >= 400) {
      // The path only, never the query string or the body.
      const fields = { method: request.method, path: new URL(request.url).pathname, status: response.status };
      if (response.status >= 500) log.error("request failed", { ...fields, error: failure });
      else log.warn("request failed", fields);
    }
    return response;
  };
}

async function answer<C>(
  handler: (request: Request, ctx: C) => Promise<Response> | Response,
  request: Request,
  ctx: C,
  onUnexpected: (e: unknown) => void,
): Promise<Response> {
  try {
    return await handler(request, ctx);
  } catch (e) {
    if (e instanceof HttpError) {
      return Response.json({ error: e.message, code: e.code, hint: e.hint } satisfies ApiErrorBody, {
        status: e.status,
      });
    }
    if (e instanceof AiUnavailableError) return aiErrorResponse(e);
    onUnexpected(e);
    const span = trace.getActiveSpan();
    span?.recordException(e instanceof Error ? e : String(e));
    span?.setStatus({ code: SpanStatusCode.ERROR });
    return Response.json({ error: "Internal error" } satisfies ApiErrorBody, { status: 500 });
  }
}

function issueMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
  return `${where}${issue?.message ?? "Invalid request"}`;
}

// Parses the query string against a schema, or throws a 400 HttpError.
export function readQuery<S extends z.ZodType>(request: Request, schema: S): z.infer<S> {
  const parsed = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) throw new HttpError(400, issueMessage(parsed.error));
  return parsed.data;
}

// The numeric [id] of a route, or a 404 HttpError when it is not a positive integer.
export async function requireId(ctx: { params: Promise<{ id: string }> }): Promise<number> {
  const id = idParam((await ctx.params).id);
  if (id === null) throw new HttpError(404, "Not found");
  return id;
}

// Reads a JSON body and checks it against a schema. On failure, returns the 400 response to send.
export async function readBody<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<{ data: z.infer<S> } | { response: Response }> {
  const body = await request.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (parsed.success) return { data: parsed.data };
  return { response: Response.json({ error: issueMessage(parsed.error) }, { status: 400 }) };
}

export const badRequest = (error: string) => Response.json({ error }, { status: 400 });

export const busy = (label?: string) =>
  Response.json({ error: `The coach is busy: ${label ?? "another AI job"}`, code: "busy" }, { status: 409 });

export const notFound = (what: string) => Response.json({ error: `${what} not found` }, { status: 404 });

export const idParam = (value: string) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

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
