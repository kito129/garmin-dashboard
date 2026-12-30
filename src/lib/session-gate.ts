// What the proxy needs when the api holds the users: which paths need no session, and who the caller is.
import { z } from "zod";

// The proxy writes the caller's role here for getViewer(). Whatever a client sends under this name is removed.
export const ROLE_HEADER = "x-rrc-role";

export const PUBLIC_PATHS: readonly string[] = [
  "/login",
  "/signup",
  "/reset",
  "/api/login",
  "/api/logout",
  "/api/signup",
  "/api/password-reset",
  "/api/monitoring",
];

export const isPublicPath = (pathname: string) => PUBLIC_PATHS.includes(pathname);

const user = z.object({ id: z.number(), email: z.string(), role: z.enum(["owner", "member"]) });

export type Session =
  { state: "user"; role: z.infer<typeof user>["role"] } | { state: "signed-out" } | { state: "unavailable" };

const TIMEOUT_MS = 3000;

// Only a user or a 401 is an answer. Anything else is "unavailable", which never lets a request through.
export async function readSession(cookie: string | null): Promise<Session> {
  try {
    const response = await fetch(`${process.env.API_ORIGIN}/api/me`, {
      headers: cookie ? { cookie } : {},
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401) return { state: "signed-out" };
    if (response.status !== 200) return { state: "unavailable" };
    return { state: "user", role: user.parse(await response.json()).role };
  } catch {
    return { state: "unavailable" };
  }
}
