import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api";
import type { TrendsData, TrendsParams } from "@/lib/contract/training";

export const trendsKeys = { all: ["trends"] as const };

// Without `from` the server starts at the earliest activity. A new range or filter keeps the old charts on
// screen until the new ones arrive.
export const trendsQuery = (params: TrendsParams) =>
  queryOptions({
    queryKey: [...trendsKeys.all, params] as const,
    queryFn: () => {
      const query = new URLSearchParams({
        to: params.to,
        sport: params.sport,
        period: params.period,
        metric: params.metric,
      });
      if (params.from) query.set("from", params.from);
      return fetchJson<TrendsData>(`/api/training/trends?${query}`);
    },
    placeholderData: keepPreviousData,
  });
