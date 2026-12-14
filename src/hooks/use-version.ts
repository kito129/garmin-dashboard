import { queryOptions, useQuery } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api";
import type { VersionBody } from "@/lib/contract/version";

export const versionQuery = () =>
  queryOptions({
    queryKey: ["version"],
    queryFn: () => fetchJson<VersionBody>("/api/version"),
    retry: false,
    staleTime: Infinity,
  });

export function useVersion() {
  return useQuery(versionQuery());
}
