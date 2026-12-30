// Who is looking at the page. Server only: in api mode it reads the request headers.
import { headers } from "next/headers";
import { authEnabled } from "@/lib/auth";
import { ROLE_HEADER } from "@/lib/session-gate";

export type Viewer = { mode: "password" | "api"; role: "owner" | "member"; canSignOut: boolean };

export async function getViewer(): Promise<Viewer> {
  // Whoever knows the password is the owner.
  if (!process.env.API_ORIGIN) return { mode: "password", role: "owner", canSignOut: authEnabled() };
  // The proxy wrote this from /api/me, so there is no second call. Anything else counts as member.
  const role = (await headers()).get(ROLE_HEADER) === "owner" ? "owner" : "member";
  return { mode: "api", role, canSignOut: true };
}
