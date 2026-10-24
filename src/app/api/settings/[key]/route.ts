import type { NextRequest } from "next/server";
import { deleteSetting, getSetting, setSetting } from "@/lib/queries/settings";
import { isSettingKey, parseSetting } from "@/lib/settings-schema";

// Only known keys can be stored, each validated against its schema; values are JSON, capped in size.
const MAX_BYTES = 64 * 1024;

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/settings/[key]">) {
  const { key } = await ctx.params;
  if (!isSettingKey(key)) return Response.json({ error: "Unknown setting" }, { status: 404 });
  return Response.json({ key, value: getSetting(key) });
}

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/settings/[key]">) {
  const { key } = await ctx.params;
  if (!isSettingKey(key)) return Response.json({ error: "Unknown setting" }, { status: 404 });
  const text = await request.text();
  if (text.length > MAX_BYTES) return Response.json({ error: "Too large" }, { status: 413 });
  let body: { value?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = parseSetting(key, body.value);
  if (!parsed.ok) return Response.json({ error: `Invalid value for ${key}: ${parsed.error}` }, { status: 400 });
  setSetting(key, parsed.value);
  return Response.json({ key, value: parsed.value });
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/settings/[key]">) {
  const { key } = await ctx.params;
  if (!isSettingKey(key)) return Response.json({ error: "Unknown setting" }, { status: 404 });
  deleteSetting(key);
  return Response.json({ key, value: null });
}
