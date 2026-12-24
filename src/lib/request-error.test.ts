import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { log } from "@/lib/log";
import { reportRequestError } from "./request-error";

const sdk = vi.hoisted(() => ({ captureRequestError: vi.fn() }));
vi.mock("@sentry/nextjs", () => sdk);

const request = {
  path: "/activities/12?email=me@example.com",
  method: "GET",
  headers: { cookie: "rrc_session=secret", authorization: "Bearer secret" },
};
const context = {
  routerKind: "App Router",
  routePath: "/activities/[id]",
  routeType: "render",
  renderSource: "react-server-components",
  revalidateReason: undefined,
  renderType: "dynamic",
} as const;
const failure = Object.assign(new Error("An error occurred in the Server Components render."), { digest: "d1g3st" });

describe("reportRequestError", () => {
  beforeEach(() => {
    vi.spyOn(log, "error").mockImplementation(() => {});
    sdk.captureRequestError.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("logs the digest and the route without the query string", async () => {
    vi.stubEnv("SENTRY_DSN", "");
    await reportRequestError(failure, request, context);
    expect(log.error).toHaveBeenCalledWith("render failed", {
      digest: "d1g3st",
      method: "GET",
      path: "/activities/12",
      route: "/activities/[id]",
      type: "render",
      error: failure,
    });
    expect(sdk.captureRequestError).not.toHaveBeenCalled();
  });

  it("sends the error to GlitchTip without request headers when a DSN is set", async () => {
    vi.stubEnv("SENTRY_DSN", "http://key@glitchtip.internal:8000/3");
    await reportRequestError(failure, request, context);
    expect(sdk.captureRequestError).toHaveBeenCalledWith(failure, { ...request, headers: {} }, context);
  });

  it("copes with a thrown value that is not an Error", async () => {
    vi.stubEnv("SENTRY_DSN", "");
    await reportRequestError("nope", request, context);
    expect(log.error).toHaveBeenCalledWith("render failed", expect.objectContaining({ digest: undefined }));
  });
});
