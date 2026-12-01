import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, errorToast, fetchJson, retryUnless404 } from "@/lib/api";

function stubFetch(status: number, body?: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("fetchJson", () => {
  it("fetchJson returns null for a 204", async () => {
    stubFetch(204);
    expect(await fetchJson("/api/x")).toBeNull();
  });

  it("fetchJson throws ApiError with status, code and hint", async () => {
    stubFetch(409, { error: "Busy", code: "busy", hint: "h" });
    const err = await fetchJson("/api/x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ message: "Busy", status: 409, code: "busy", hint: "h" });
  });

  it("fetchJson joins an errors array into the message", async () => {
    stubFetch(400, { error: "Invalid score", errors: ["a", "b"] });
    const err = (await fetchJson("/api/x").catch((e) => e)) as Error;
    expect(err.message).toBe("a · b");
  });
});

describe("errorToast", () => {
  it("errorToast uses the hint as description", () => {
    expect(errorToast(new ApiError("Busy", 409, "Try later"))).toEqual({ message: "Busy", description: "Try later" });
    expect(errorToast(new Error("x"))).toEqual({ message: "x" });
    expect(errorToast("nope")).toEqual({ message: "Something went wrong" });
  });
});

describe("retryUnless404", () => {
  it("retryUnless404 stops on a 404 and retries other errors up to 3 times", () => {
    expect(retryUnless404(0, new ApiError("Not found", 404))).toBe(false);
    expect(retryUnless404(0, new ApiError("Busy", 500))).toBe(true);
    expect(retryUnless404(2, new Error("network"))).toBe(true);
    expect(retryUnless404(3, new Error("network"))).toBe(false);
  });
});
