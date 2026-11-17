// Fetch helpers for client components talking to our own route handlers.

// An error that carries the server's { error, hint } body, so the UI can say what to fix.
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly hint?: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body === undefined ? init?.headers : { "Content-Type": "application/json", ...init?.headers },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    // The padel 400 also returns per-set messages in `errors`; they say more than `error`.
    const message =
      Array.isArray(body?.errors) && body.errors.length
        ? body.errors.join(" · ")
        : (body?.error ?? `${url} → ${res.status}`);
    throw new ApiError(message, res.status, body?.hint, body?.code);
  }
  return body as T;
}

// Query retry rule: a 404 is an answer, not a glitch, so do not retry it. Anything else retries up to 3 times.
export const retryUnless404 = (failureCount: number, error: unknown) =>
  !(error instanceof ApiError && error.status === 404) && failureCount < 3;

// Text for the global mutation error toast.
export function errorToast(error: unknown): { message: string; description?: string } {
  if (error instanceof ApiError) return { message: error.message, description: error.hint };
  if (error instanceof Error) return { message: error.message };
  return { message: "Something went wrong" };
}

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: { toast?: boolean };
  }
}
