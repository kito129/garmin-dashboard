import { type NextRequest, NextResponse } from "next/server";
import { authEnabled, isValidSession, SESSION_COOKIE } from "@/lib/auth";
import { isApiPath, isDeniedForMember } from "@/lib/ported-paths";
import { isPublicPath, readSession, ROLE_HEADER } from "@/lib/session-gate";
import { withTraceContext } from "@/lib/trace-headers";

// The gate in front of every page and API route. With API_ORIGIN the api says who the caller is, without it
// DASHBOARD_PASSWORD decides. The value is inlined at build time, so write it out as process.env.API_ORIGIN.
export function proxy(request: NextRequest) {
  return process.env.API_ORIGIN ? sessionGate(request) : passwordGate(request);
}

const pass = (headers: Headers) => NextResponse.next({ request: { headers: withTraceContext(headers) } });

const signInRequired = () => NextResponse.json({ error: "Sign in required" }, { status: 401 });

function toLogin(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Build the URL from the host the browser used: inside Docker the server itself listens on
  // 0.0.0.0, and a reverse proxy passes the public host and scheme in x-forwarded-*.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
  const login = new URL(`${proto}://${host}/login`);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

// The login flow and the error tunnel are open in password mode, along with anything that only starts like them.
const OPEN_WITH_PASSWORD = /^\/(login|api\/login|api\/monitoring)/;

async function passwordGate(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (OPEN_WITH_PASSWORD.test(pathname)) return NextResponse.next();
  if (!authEnabled() || (await isValidSession(request.cookies.get(SESSION_COOKIE)?.value))) {
    return pass(request.headers);
  }
  return pathname.startsWith("/api/") ? signInRequired() : toLogin(request);
}

async function sessionGate(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete(ROLE_HEADER);
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname)) return pass(headers);

  const session = await readSession(request.headers.get("cookie"));
  if (session.state === "unavailable") {
    const error = "Sign-in service unavailable";
    return isApiPath(pathname)
      ? NextResponse.json({ error }, { status: 503 })
      : new NextResponse(error, { status: 503 });
  }
  if (session.state === "signed-out") return isApiPath(pathname) ? signInRequired() : toLogin(request);
  if (session.role === "member" && isDeniedForMember(pathname)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  headers.set(ROLE_HEADER, session.role);
  return pass(headers);
}

export const config = {
  // Everything except public static assets. The login flow is included: the proxy has to clean its headers.
  matcher: ["/((?!_next/static|_next/image|icon.svg|brand/|maplibre/).*)"],
};
