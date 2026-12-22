import { type NextRequest, NextResponse } from "next/server";
import { authEnabled, isValidSession, SESSION_COOKIE } from "@/lib/auth";
import { withTraceContext } from "@/lib/trace-headers";

// Password gate in front of every page and API route when DASHBOARD_PASSWORD is set.
export async function proxy(request: NextRequest) {
  if (!authEnabled() || (await isValidSession(request.cookies.get(SESSION_COOKIE)?.value))) {
    return NextResponse.next({ request: { headers: withTraceContext(request.headers) } });
  }
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  // Build the URL from the host the browser used: inside Docker the server itself listens on
  // 0.0.0.0, and a reverse proxy passes the public host and scheme in x-forwarded-*.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  const login = new URL(`${proto}://${host}/login`);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except the login flow, the error tunnel and public static assets.
  matcher: ["/((?!login|api/login|api/monitoring|_next/static|_next/image|icon.svg|brand/|maplibre/).*)"],
};
