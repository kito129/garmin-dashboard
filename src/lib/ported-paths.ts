// The api paths that FastAPI serves. The same list forwards them and says which ones members may call. Before adding a
// path that still has a Next handler, make sure the rewrite wins over it: that handler knows nothing about users.
export const PORTED_PATHS: readonly string[] = ["/api/version", "/api/login", "/api/logout", "/api/me"];

// Whether this is an api path once decoded, because Next serves the decoded form too. Undecodable counts as one.
export function isApiPath(pathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname).toLowerCase();
  } catch {
    return true;
  }
  return decoded === "/api" || decoded.startsWith("/api/");
}

// Whether a signed-in member must not reach this path. Pages are never denied here, and on an api path only an exact
// raw match is allowed.
export function isDeniedForMember(pathname: string): boolean {
  return isApiPath(pathname) && !PORTED_PATHS.includes(pathname);
}
