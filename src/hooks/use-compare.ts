import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { fetchJson, retryUnless404 } from "@/lib/api";
import type { CompareData } from "@/lib/contract/activities";

export const compareKeys = { all: ["compare"] as const };

// The first id is the reference, so the order is part of the key. Picking new ids keeps the old comparison on
// screen until the new one arrives.
export const compareQuery = (ids: number[]) =>
  queryOptions({
    queryKey: [...compareKeys.all, ids.join(",")] as const,
    queryFn: () => fetchJson<CompareData>(`/api/compare?ids=${ids.join(",")}`),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
    retry: retryUnless404,
  });
