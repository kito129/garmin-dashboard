import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ init: vi.fn(), captureException: vi.fn() }));
vi.mock("@sentry/nextjs", () => sdk);

describe("browser error reporting", () => {
  beforeEach(() => {
    vi.resetModules();
    sdk.init.mockReset();
    sdk.captureException.mockReset();
  });

  it("loads nothing without a DSN", async () => {
    const { initBrowserSentry, reportBrowserError } = await import("./sentry-browser");
    initBrowserSentry("");
    await reportBrowserError(new Error("boom"));
    expect(sdk.init).not.toHaveBeenCalled();
    expect(sdk.captureException).not.toHaveBeenCalled();
  });

  it("initializes once with the tunnel on the app origin", async () => {
    const { initBrowserSentry } = await import("./sentry-browser");
    initBrowserSentry("http://key@glitchtip.internal:8000/3");
    initBrowserSentry("http://key@glitchtip.internal:8000/3");
    await vi.waitFor(() => expect(sdk.init).toHaveBeenCalledTimes(1));
    expect(sdk.init).toHaveBeenCalledWith(
      expect.objectContaining({ dsn: "http://key@glitchtip.internal:8000/3", tunnel: "/api/monitoring" }),
    );
  });

  it("reports an error thrown in the browser", async () => {
    const { initBrowserSentry, reportBrowserError } = await import("./sentry-browser");
    initBrowserSentry("http://key@glitchtip.internal:8000/3");
    const error = new Error("boom");
    await reportBrowserError(error);
    expect(sdk.captureException).toHaveBeenCalledWith(error);
  });

  it("skips an error the server already reported, which carries a digest", async () => {
    const { initBrowserSentry, reportBrowserError } = await import("./sentry-browser");
    initBrowserSentry("http://key@glitchtip.internal:8000/3");
    await reportBrowserError(Object.assign(new Error("An error occurred"), { digest: "123" }));
    expect(sdk.captureException).not.toHaveBeenCalled();
  });

  it("keeps an error reported before the SDK is initialized and sends it once it is", async () => {
    const { initBrowserSentry, reportBrowserError } = await import("./sentry-browser");
    const error = new Error("early");
    await reportBrowserError(error);
    expect(sdk.captureException).not.toHaveBeenCalled();
    initBrowserSentry("http://key@glitchtip.internal:8000/3");
    await vi.waitFor(() => expect(sdk.captureException).toHaveBeenCalledWith(error));
  });

  it("drops early errors when no DSN ever arrives", async () => {
    const { initBrowserSentry, reportBrowserError } = await import("./sentry-browser");
    await reportBrowserError(new Error("early"));
    initBrowserSentry("");
    expect(sdk.captureException).not.toHaveBeenCalled();
  });
});
