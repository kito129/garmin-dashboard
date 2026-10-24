import type { z } from "zod";

// Reads a JSON body and checks it against a schema. On failure, returns the 400 response to send.
export async function readBody<S extends z.ZodType>(request: Request, schema: S): Promise<{ data: z.infer<S> } | { response: Response }> {
  const body = await request.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (parsed.success) return { data: parsed.data };
  const issue = parsed.error.issues[0];
  const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
  return { response: Response.json({ error: `${where}${issue?.message ?? "Invalid request"}` }, { status: 400 }) };
}

export const notFound = (what: string) => Response.json({ error: `${what} not found` }, { status: 404 });

export const idParam = (value: string) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// A file the browser saves instead of showing.
export const download = (body: Uint8Array | string, name: string, type: string) =>
  new Response(typeof body === "string" ? body : new Uint8Array(body), {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
