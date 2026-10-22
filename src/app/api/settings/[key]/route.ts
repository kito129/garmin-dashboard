import type { NextRequest } from "next/server";
import { deleteSetting, getSetting, setSetting } from "@/lib/queries/settings";

// Only known UI preferences can be stored; values are JSON, capped in size.
const KEYS = new Set(["dashboard.layout"]);
const MAX_BYTES = 64 * 1024;

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/settings/[key]">) {
  const { key } = await ctx.params;
  if (!KEYS.has(key)) return Response.json({ error: "Unknown setting" }, { status: 404 });
  return Response.json({ key, value: getSetting(key) });
}

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/settings/[key]">) {
  const { key } = await ctx.params;
  if (!KEYS.has(key)) return Response.json({ error: "Unknown setting" }, { status: 404 });
  const text = await request.text();
  if (text.length > MAX_BYTES) return Response.json({ error: "Too large" }, { status: 413 });
  let body: { value?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  setSetting(key, body.value ?? null);
  return Response.json({ key, value: body.value ?? null });
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/settings/[key]">) {
  const { key } = await ctx.params;
  if (!KEYS.has(key)) return Response.json({ error: "Unknown setting" }, { status: 404 });
  deleteSetting(key);
  return Response.json({ key, value: null });
}
