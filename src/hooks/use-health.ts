import { queryOptions, useQuery } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api";
import type { DayDetail } from "@/lib/contract/health";
import type { HealthDay } from "@/lib/contract/health";

export const healthKeys = {
  all: ["health"] as const,
  range: (days: number | string) => ["health", String(days)] as const,
  // Keyed outside the ["health"] root on purpose: this key must stay identical to the pre-T3 key, so invalidating healthKeys.all does not refetch the intraday detail.
  day: (date: string) => ["health-day", date] as const,
};

export const healthQuery = (days: number | string) =>
  queryOptions({
    queryKey: healthKeys.range(days),
    queryFn: () => fetchJson<HealthDay[]>(`/api/health?days=${days}`),
    placeholderData: (previous) => previous,
  });

export const healthDayQuery = (date: string) =>
  queryOptions({
    queryKey: healthKeys.day(date),
    queryFn: () => fetchJson<DayDetail>(`/api/health/day?date=${date}`),
    staleTime: 10 * 60_000,
  });

export function useHealth(days: number) {
  return useQuery(healthQuery(days));
}
