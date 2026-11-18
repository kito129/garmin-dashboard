import { queryOptions } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api";
import type { TrendsData, TrendsParams } from "@/lib/contract/training";

// Under "activities" so a note or padel save, which refreshes every activity query, refreshes these too.
export const trendsKeys = { all: ["activities", "trends"] as const };

// Without `from` the server starts at the earliest activity. A new range or sport keeps the old charts on
// screen until the new ones arrive; a new measure or period does not, since the old bars would be read in
// the new unit.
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
    placeholderData: (previous, previousQuery) => {
      const old = previousQuery?.queryKey[2];
      return old?.metric === params.metric && old?.period === params.period ? previous : undefined;
    },
  });
