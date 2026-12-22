import { describe, expect, it } from "vitest";
import { sentryOptions } from "./sentry-options";

describe("sentryOptions", () => {
  it("passes the DSN and switches every data category off", () => {
    const options = sentryOptions("http://key@glitchtip.internal:8000/3");
    expect(options.dsn).toBe("http://key@glitchtip.internal:8000/3");
    expect(options.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    });
  });

  it("does not turn tracing on", () => {
    const options = sentryOptions("http://key@glitchtip.internal:8000/3");
    expect(options).not.toHaveProperty("tracesSampleRate");
    expect(options).not.toHaveProperty("tracesSampler");
  });
});
