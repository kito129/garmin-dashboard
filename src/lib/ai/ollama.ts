import { isCloudModel } from "./config";

export type OllamaModel = {
  name: string;
  sizeBytes: number | null;
  family: string | null;
  parameterSize: string | null;
  quantization: string | null;
  cloud: boolean;
  capabilities: string[];
  contextLength: number | null;
};

type TagsResponse = {
  models?: {
    name: string;
    size?: number;
    remote_host?: string;
    details?: { family?: string; parameter_size?: string; quantization_level?: string };
  }[];
};
type ShowResponse = { capabilities?: string[]; model_info?: Record<string, unknown> };

const TIMEOUT_MS = 2_000;
const SHOW_TTL_MS = 60_000;

async function getJson<T>(url: string, init?: RequestInit, timeoutMs = TIMEOUT_MS): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error((body as { error?: string }).error ?? `${url} → ${res.status}`);
    Object.assign(error, { status: res.status });
    throw error;
  }
  return body as T;
}

export async function ollamaVersion(baseUrl: string): Promise<string> {
  return (await getJson<{ version: string }>(`${baseUrl}/api/version`)).version;
}

type ShowInfo = { capabilities: string[]; contextLength: number | null };
const showCache = ((
  globalThis as typeof globalThis & { __ollamaShow?: Map<string, { at: number; info: ShowInfo }> }
).__ollamaShow ??= new Map());

// Capabilities (completion, tools, thinking, vision…) come from /api/show. Cached briefly because
// every AI request checks them before it starts.
export async function showModel(baseUrl: string, model: string): Promise<ShowInfo> {
  const key = `${baseUrl}|${model}`;
  const cached = showCache.get(key);
  if (cached && Date.now() - cached.at < SHOW_TTL_MS) return cached.info;
  const body = await getJson<ShowResponse>(
    `${baseUrl}/api/show`,
    { method: "POST", body: JSON.stringify({ model }) },
    5_000,
  );
  const contextKey = Object.keys(body.model_info ?? {}).find((k) => k.endsWith(".context_length"));
  const contextLength = contextKey ? Number(body.model_info![contextKey]) || null : null;
  const info = { capabilities: body.capabilities ?? [], contextLength };
  showCache.set(key, { at: Date.now(), info });
  return info;
}

export async function listModels(baseUrl: string): Promise<OllamaModel[]> {
  const tags = await getJson<TagsResponse>(`${baseUrl}/api/tags`);
  return Promise.all(
    (tags.models ?? []).map(async (m) => {
      const show = await showModel(baseUrl, m.name).catch(() => ({ capabilities: [], contextLength: null }));
      return {
        name: m.name,
        sizeBytes: m.size ?? null,
        family: m.details?.family || null,
        parameterSize: m.details?.parameter_size || null,
        quantization: m.details?.quantization_level || null,
        cloud: Boolean(m.remote_host) || isCloudModel(m.name),
        capabilities: show.capabilities,
        contextLength: show.contextLength,
      };
    }),
  );
}
