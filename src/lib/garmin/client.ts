import createClient from "openapi-fetch";
import { getDb } from "../db";
import { getEnv } from "../env";
import { getState, setState } from "../queries/sync-state";
import type { paths } from "./schema";

export const GARMIN_BASE_URL = "https://personal.connectapi.garmin.com";
const TOKEN_URL = `${GARMIN_BASE_URL}/personalapitoken-service/personal-api/personal-api-key/token`;

// The token is valid for 24h; renew a few minutes early so a request never races the expiry.
const REFRESH_MARGIN_S = 300;
const FALLBACK_TTL_S = 23 * 3600;
// Rate limits are undocumented, so keep a small gap between requests and back off on 429/5xx.
const MIN_GAP_MS = 120;
const MAX_RETRIES = 3;
const RETRYABLE = new Set([429, 502, 503, 504]);

export class GarminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GarminApiError";
  }
}

type TokenState = { token: string; exp: number; scopes: string[] };

const globalState = globalThis as typeof globalThis & {
  __garminToken?: TokenState;
  __garminTokenRequest?: Promise<TokenState>;
};

// The token is also kept in the database: every process, worker and restart reuses it instead
// of asking Garmin again (the token endpoint is rate limited, 429).
const TOKEN_KEY = "garmin_token";
const BACKOFF_KEY = "garmin_token_backoff_until";

function readStored<T>(key: string): T | null {
  try {
    const raw = getState(getDb(), key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeStored(key: string, value: unknown) {
  try {
    setState(getDb(), key, JSON.stringify(value));
  } catch {
    // Without the database the token simply lives in memory.
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const nowS = () => Math.floor(Date.now() / 1000);

function getApiKey(): string {
  const key = getEnv().garminApiKey;
  if (!key) throw new GarminApiError("GARMIN_API_KEY is not set", 500);
  return key;
}

// The token endpoint answers with the bare JWT as text/plain; its payload carries exp and scope.
function parseToken(jwt: string): TokenState {
  try {
    const claims = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
    return {
      token: jwt,
      exp: typeof claims.exp === "number" ? claims.exp : nowS() + FALLBACK_TTL_S,
      scopes: Array.isArray(claims.scope) ? claims.scope : [],
    };
  } catch {
    return { token: jwt, exp: nowS() + FALLBACK_TTL_S, scopes: [] };
  }
}

const DEFAULT_TOKEN_BACKOFF_S = 15 * 60;

async function requestToken(): Promise<TokenState> {
  const backoffUntil = readStored<number>(BACKOFF_KEY) ?? 0;
  if (backoffUntil > nowS()) {
    const minutes = Math.ceil((backoffUntil - nowS()) / 60);
    throw new GarminApiError(
      `Token request failed with 429 (Garmin rate limit; retrying in about ${minutes} min)`,
      429,
    );
  }

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { Authorization: `ApiKey ${getApiKey()}` },
    cache: "no-store",
  });
  if (res.status === 429) {
    const retryAfter = Number(res.headers.get("retry-after"));
    const wait = retryAfter > 0 ? retryAfter : DEFAULT_TOKEN_BACKOFF_S;
    writeStored(BACKOFF_KEY, nowS() + wait);
    throw new GarminApiError(
      `Token request failed with 429 (Garmin rate limit; retrying in about ${Math.ceil(wait / 60)} min)`,
      429,
    );
  }
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403 ? " (the API key is invalid, revoked or expired)" : "";
    throw new GarminApiError(`Token request failed with ${res.status}${hint}`, res.status);
  }
  const state = parseToken((await res.text()).trim());
  writeStored(TOKEN_KEY, state);
  return state;
}

const fresh = (state: TokenState | null | undefined): state is TokenState =>
  Boolean(state && state.exp - nowS() > REFRESH_MARGIN_S);

export async function getAccessToken(force = false): Promise<string> {
  if (!force) {
    if (fresh(globalState.__garminToken)) return globalState.__garminToken.token;
    const stored = readStored<TokenState>(TOKEN_KEY);
    if (fresh(stored)) return (globalState.__garminToken = stored).token;
  }

  // Concurrent callers share one in-flight token request.
  globalState.__garminTokenRequest ??= requestToken()
    .then((state) => (globalState.__garminToken = state))
    .finally(() => {
      globalState.__garminTokenRequest = undefined;
    });
  return (await globalState.__garminTokenRequest).token;
}

export async function getTokenInfo(): Promise<{ expiresAt: Date; scopes: string[] }> {
  await getAccessToken();
  const { exp, scopes } = globalState.__garminToken!;
  return { expiresAt: new Date(exp * 1000), scopes };
}

let lastRequestAt = 0;
let queue: Promise<void> = Promise.resolve();

function throttle(): Promise<void> {
  const turn = queue.then(async () => {
    const wait = lastRequestAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
  });
  queue = turn.catch(() => {});
  return turn;
}

function retryDelayMs(res: Response, attempt: number): number {
  const retryAfter = Number(res.headers.get("retry-after"));
  return retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt;
}

async function authedFetch(request: Request): Promise<Response> {
  let forceToken = false;
  for (let attempt = 0; ; attempt++) {
    const req = request.clone();
    req.headers.set("Authorization", `Bearer ${await getAccessToken(forceToken)}`);
    await throttle();
    const res = await fetch(req, { cache: "no-store" });

    if (res.status === 401 && !forceToken) {
      forceToken = true;
      continue;
    }
    if (RETRYABLE.has(res.status) && attempt < MAX_RETRIES) {
      await sleep(retryDelayMs(res, attempt));
      continue;
    }
    return res;
  }
}

let client: ReturnType<typeof createClient<paths>> | undefined;

export function garmin() {
  return (client ??= createClient<paths>({ baseUrl: GARMIN_BASE_URL, fetch: authedFetch }));
}

type FetchResult<T> = { data?: T; error?: unknown; response: Response };

export async function unwrap<T>(result: Promise<FetchResult<T>>): Promise<T> {
  const { data, error, response } = await result;
  if (!response.ok || data === undefined) {
    const detail = typeof error === "string" ? error : JSON.stringify(error ?? "");
    throw new GarminApiError(`${response.url} → ${response.status} ${detail}`.trim(), response.status);
  }
  return data;
}

// The activity file endpoint returns a zip that contains the .fit file.
export async function downloadActivityFile(activityId: number): Promise<Uint8Array> {
  const res = await authedFetch(new Request(`${GARMIN_BASE_URL}/download-service/files/activity/${activityId}`));
  if (!res.ok) throw new GarminApiError(`FIT download for ${activityId} → ${res.status}`, res.status);
  return new Uint8Array(await res.arrayBuffer());
}
