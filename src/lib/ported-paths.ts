// The api paths that FastAPI serves. The same list forwards them and lets members call them, so a path cannot be
// open to members while a Next handler, which knows nothing about users, still answers it.
export const PORTED_PATHS: readonly string[] = ["/api/version"];

// Whether a signed-in member must not reach this path. Pages are never denied here. A path counts as an api path
// if it is one once decoded, because Next serves the decoded form too, and only an exact raw match is allowed.
export function isDeniedForMember(pathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname).toLowerCase();
  } catch {
    return true;
  }
  if (decoded !== "/api" && !decoded.startsWith("/api/")) return false;
  return !PORTED_PATHS.includes(pathname);
}
