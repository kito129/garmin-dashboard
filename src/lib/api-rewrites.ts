// Paths the FastAPI backend serves instead of a Next route handler. An empty origin means no rewrites.
const API_PATHS = ["/api/version"];

export function apiRewrites(origin: string) {
  return origin ? API_PATHS.map((path) => ({ source: path, destination: `${origin}${path}` })) : [];
}
