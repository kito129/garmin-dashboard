import { badRequest, route } from "@/app/api/_lib/http";
import { deleteSetting, getSetting, setSetting } from "@/lib/queries/settings";
import { isSettingKey, parseSetting } from "@/lib/contract/settings";

// Only known keys can be stored, each validated against its schema; values are JSON, capped in size.
const MAX_BYTES = 64 * 1024;

export const GET = route(async (_request, ctx: RouteContext<"/api/settings/[key]">) => {
  const { key } = await ctx.params;
  if (!isSettingKey(key)) return Response.json({ error: "Unknown setting" }, { status: 404 });
  return Response.json({ key, value: getSetting(key) });
});

export const PUT = route(async (request, ctx: RouteContext<"/api/settings/[key]">) => {
  const { key } = await ctx.params;
  if (!isSettingKey(key)) return Response.json({ error: "Unknown setting" }, { status: 404 });
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BYTES) return Response.json({ error: "Too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return badRequest("Invalid JSON");
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return badRequest('Expected {"value": …}');
  const parsed = parseSetting(key, (body as { value?: unknown }).value);
  if (!parsed.ok) return badRequest(`Invalid value for ${key}: ${parsed.error}`);
  // The column takes no SQL NULL, and a key with no row reads as null.
  if (parsed.value === null) deleteSetting(key);
  else setSetting(key, parsed.value);
  return Response.json({ key, value: parsed.value });
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/settings/[key]">) => {
  const { key } = await ctx.params;
  if (!isSettingKey(key)) return Response.json({ error: "Unknown setting" }, { status: 404 });
  deleteSetting(key);
  return new Response(null, { status: 204 });
});
