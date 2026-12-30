import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

const api = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("API_ORIGIN", "http://api.invalid");
  vi.stubEnv("DASHBOARD_PASSWORD", "");
  api.mockReset();
  vi.stubGlobal("fetch", api);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const call = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`http://app.test${path}`, { headers: { cookie: "rrc_sid=token", ...headers } }));

const signedInAs = (role: string) => api.mockImplementation(async () => Response.json({ id: 1, email: "a@b.c", role }));

const passes = (response: Response) => response.headers.get("x-middleware-next") === "1";

// The request headers Next goes on with: the listed ones, with these values. Any other one is dropped.
const forwarded = (response: Response, name: string) =>
  response.headers.get("x-middleware-override-headers")?.split(",").includes(name)
    ? response.headers.get(`x-middleware-request-${name}`)
    : undefined;

async function expectUnavailable() {
  const apiPath = await call("/api/activities");
  expect(apiPath.status).toBe(503);
  expect(await apiPath.json()).toEqual({ error: "Sign-in service unavailable" });
  expect(passes(apiPath)).toBe(false);
  const page = await call("/settings");
  expect(page.status).toBe(503);
  expect(passes(page)).toBe(false);
}

describe("proxy with user sessions", () => {
  it("api down refuses access", async () => {
    api.mockRejectedValue(new TypeError("fetch failed"));
    await expectUnavailable();
  });

  it("refuses access when /api/me takes more than 3 seconds", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort(new Error("late")));
    api.mockImplementation(async (_url, init) => {
      init?.signal?.throwIfAborted();
      return Response.json({ id: 1, email: "a@b.c", role: "owner" });
    });
    await expectUnavailable();
    expect(timeout).toHaveBeenCalledWith(3000);
  });

  it.each([
    ["a server error", () => new Response("boom", { status: 500 })],
    ["a refusal", () => Response.json({ error: "no" }, { status: 403 })],
    ["a redirect", () => new Response(null, { status: 302, headers: { location: "/x" } })],
    ["a page", () => new Response("<html></html>")],
    ["an unknown role", () => Response.json({ id: 1, email: "a@b.c", role: "admin" })],
    ["no user", () => Response.json({ role: "owner" })],
  ])("refuses access when /api/me answers %s", async (_name, answer) => {
    api.mockImplementation(async () => answer());
    await expectUnavailable();
  });

  it("asks the api who the caller is, with the caller's cookie", async () => {
    signedInAs("owner");
    await call("/settings", { cookie: "rrc_sid=abc; theme=dark" });
    const [url, init] = api.mock.calls[0];
    expect(url).toBe("http://api.invalid/api/me");
    expect(init).toMatchObject({ headers: { cookie: "rrc_sid=abc; theme=dark" }, redirect: "manual" });
  });

  it("sends a signed out visitor to the login page, or answers 401 on an api path", async () => {
    api.mockImplementation(async () => Response.json({ error: "Sign in required" }, { status: 401 }));
    const page = await call("/activities?sport=run");
    expect(page.headers.get("location")).toBe("http://app.test/login?next=%2Factivities%3Fsport%3Drun");
    for (const path of ["/api/activities", "/api/version", "/%61pi/backup"]) {
      const response = await call(path);
      expect(response.status, path).toBe(401);
      expect(await response.json()).toEqual({ error: "Sign in required" });
    }
  });

  it("answers a member 404 on a path that is not ported", async () => {
    signedInAs("member");
    for (const path of ["/api/backup", "/api/activities/1/insight", "/%61pi/backup", "/api/backup.rsc"]) {
      const response = await call(path);
      expect(response.status, path).toBe(404);
      expect(await response.json()).toEqual({ error: "Not found" });
    }
    for (const path of ["/settings", "/api/version", "/api/me"]) expect(passes(await call(path)), path).toBe(true);
  });

  it("lets the owner through", async () => {
    signedInAs("owner");
    expect(passes(await call("/api/backup"))).toBe(true);
  });

  it("writes the role from its one /api/me call, over whatever the client sent", async () => {
    signedInAs("member");
    const response = await call("/settings", { "x-rrc-role": "owner" });
    expect(forwarded(response, "x-rrc-role")).toBe("member");
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("lets the login flow through without a session, and drops the role header", async () => {
    api.mockRejectedValue(new TypeError("fetch failed"));
    const open = ["/login?next=%2F", "/signup", "/reset", "/api/login", "/api/logout", "/api/signup"];
    for (const path of [...open, "/api/password-reset", "/api/monitoring"]) {
      const response = await call(path, { "x-rrc-role": "owner" });
      expect(passes(response), path).toBe(true);
      expect(forwarded(response, "x-rrc-role"), path).toBeUndefined();
    }
    expect(api).not.toHaveBeenCalled();
  });

  it("opens only those exact paths", async () => {
    api.mockImplementation(async () => new Response(null, { status: 401 }));
    for (const path of ["/api/signup/x", "/api/loginx", "/API/login", "/%6Cogin", "/login/x", "/signup-x", "/api/me"]) {
      expect(passes(await call(path)), path).toBe(false);
    }
  });
});

describe("proxy with a password", () => {
  beforeEach(() => {
    vi.stubEnv("API_ORIGIN", "");
    vi.stubEnv("DASHBOARD_PASSWORD", "throwaway-pass");
  });

  it("never asks the api", async () => {
    expect((await call("/api/activities")).status).toBe(401);
    expect((await call("/settings")).headers.get("location")).toBe("http://app.test/login?next=%2Fsettings");
    for (const path of ["/login", "/api/login", "/api/monitoring"]) expect(passes(await call(path)), path).toBe(true);
    expect(api).not.toHaveBeenCalled();
  });

  it("keeps the other new public paths behind the password", async () => {
    for (const path of ["/signup", "/api/logout"]) expect(passes(await call(path)), path).toBe(false);
  });
});
