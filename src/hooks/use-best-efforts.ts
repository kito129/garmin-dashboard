import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api";
import type { BestEffortsData, BestEffortsParams } from "@/lib/contract/training";

// Under "activities" so a note or padel save, which refreshes every activity query, refreshes this too.
export const bestEffortsKeys = { all: ["activities", "best-efforts"] as const };

// Without `from` the server starts at the earliest run. A new period shows the same distances in the
// same unit, so the old charts stay on screen until the new ones arrive.
export const bestEffortsQuery = (params: BestEffortsParams) =>
  queryOptions({
    queryKey: [...bestEffortsKeys.all, params] as const,
    queryFn: () => {
      const query = new URLSearchParams({ to: params.to });
      if (params.from) query.set("from", params.from);
      return fetchJson<BestEffortsData>(`/api/activities/best-efforts?${query}`);
    },
    placeholderData: keepPreviousData,
  });
