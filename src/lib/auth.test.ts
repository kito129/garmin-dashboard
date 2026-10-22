import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPassword, isValidSession, safeNext, sessionToken } from "./auth";

afterEach(() => vi.unstubAllEnvs());

describe("auth", () => {
  it("lets everyone in when no password is configured", async () => {
    vi.stubEnv("DASHBOARD_PASSWORD", "");
    expect(await isValidSession(undefined)).toBe(true);
    expect(await checkPassword("anything")).toBe(false);
  });

  it("checks the password and accepts only the matching session cookie", async () => {
    vi.stubEnv("DASHBOARD_PASSWORD", "risotto");
    expect(await checkPassword("risotto")).toBe(true);
    expect(await checkPassword("Risotto")).toBe(false);

    const token = await sessionToken();
    expect(await isValidSession(token)).toBe(true);
    expect(await isValidSession(undefined)).toBe(false);
    expect(await isValidSession(`${token}x`)).toBe(false);
  });

  it("invalidates sessions when the password changes", async () => {
    vi.stubEnv("DASHBOARD_PASSWORD", "first");
    const token = await sessionToken();
    vi.stubEnv("DASHBOARD_PASSWORD", "second");
    expect(await isValidSession(token)).toBe(false);
  });

  it("only redirects to local paths after login", () => {
    expect(safeNext("/activities?x=1")).toBe("/activities?x=1");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});
