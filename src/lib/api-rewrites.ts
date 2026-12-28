import { PORTED_PATHS } from "./ported-paths";

// Paths the FastAPI backend serves instead of a Next route handler. An empty origin means no rewrites.
export function apiRewrites(origin: string) {
  return origin ? PORTED_PATHS.map((path) => ({ source: path, destination: `${origin}${path}` })) : [];
}
