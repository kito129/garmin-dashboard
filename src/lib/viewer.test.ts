import { afterEach, describe, expect, it, vi } from "vitest";
import { getViewer } from "./viewer";

const sent = new Headers();
vi.mock("next/headers", () => ({ headers: async () => sent }));

afterEach(() => {
  vi.unstubAllEnvs();
  sent.delete("x-rrc-role");
});

describe("getViewer", () => {
  it("is the owner in password mode, who can sign out only when a password is set", async () => {
    vi.stubEnv("API_ORIGIN", "");
    vi.stubEnv("DASHBOARD_PASSWORD", "");
    expect(await getViewer()).toEqual({ mode: "password", role: "owner", canSignOut: false });
    vi.stubEnv("DASHBOARD_PASSWORD", "throwaway-pass");
    expect(await getViewer()).toEqual({ mode: "password", role: "owner", canSignOut: true });
  });

  it("takes the role the proxy wrote", async () => {
    vi.stubEnv("API_ORIGIN", "http://api.invalid");
    sent.set("x-rrc-role", "owner");
    expect(await getViewer()).toEqual({ mode: "api", role: "owner", canSignOut: true });
  });

  it("counts a missing or unknown role as member", async () => {
    vi.stubEnv("API_ORIGIN", "http://api.invalid");
    expect((await getViewer()).role).toBe("member");
    for (const role of ["admin", "Owner", "owner, member", ""]) {
      sent.set("x-rrc-role", role);
      expect((await getViewer()).role, role).toBe("member");
    }
  });
});
