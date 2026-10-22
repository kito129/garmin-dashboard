import { checkPassword, safeNext, SESSION_COOKIE, SESSION_MAX_AGE_S, sessionToken } from "@/lib/auth";

const FAILED_LOGIN_DELAY_MS = 800;

// Relative Location headers keep redirects correct behind Docker or a reverse proxy.
const redirect = (location: string, headers: Record<string, string> = {}) =>
  new Response(null, { status: 303, headers: { Location: location, ...headers } });

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const password = String(form?.get("password") ?? "");
  const next = safeNext(String(form?.get("next") ?? "/"));

  if (!(await checkPassword(password))) {
    // Slow down guessing; a single-user dashboard never needs fast retries.
    await new Promise((resolve) => setTimeout(resolve, FAILED_LOGIN_DELAY_MS));
    return redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  }

  const https = request.headers.get("x-forwarded-proto") === "https" || new URL(request.url).protocol === "https:";
  const cookie = [
    `${SESSION_COOKIE}=${await sessionToken()}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE_S}`,
    ...(https ? ["Secure"] : []),
  ].join("; ");
  return redirect(next, { "Set-Cookie": cookie });
}
