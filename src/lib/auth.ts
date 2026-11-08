// Single-password gate for a self-hosted install. Enabled only when DASHBOARD_PASSWORD is set.
// The session cookie is an HMAC derived from the password, so it is stateless and changing the
// password signs everyone out. Web Crypto only, so it runs in the proxy as well as in routes.

import { getEnv } from "@/lib/env";

export const SESSION_COOKIE = "rrc_session";
export const SESSION_MAX_AGE_S = 30 * 24 * 3600;

const encoder = new TextEncoder();

export function authEnabled(): boolean {
  return Boolean(getEnv().dashboardPassword);
}

async function hmac(key: string, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message)));
}

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function sessionToken(): Promise<string> {
  const password = getEnv().dashboardPassword ?? "";
  // AUTH_SECRET lets you rotate sessions without changing the password.
  return toBase64Url(await hmac(`${getEnv().authSecret ?? ""}:${password}`, "rrc-session-v1"));
}

export async function isValidSession(cookie: string | undefined): Promise<boolean> {
  if (!authEnabled()) return true;
  if (!cookie) return false;
  return equalBytes(encoder.encode(cookie), encoder.encode(await sessionToken()));
}

// Constant-time comparison: compare HMACs of both strings rather than the strings themselves.
export async function checkPassword(input: string): Promise<boolean> {
  const password = getEnv().dashboardPassword;
  if (!password) return false;
  const [a, b] = await Promise.all([hmac("rrc-password-check", input), hmac("rrc-password-check", password)]);
  return equalBytes(a, b);
}

// Only same-site relative paths are allowed after login (no open redirects).
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
