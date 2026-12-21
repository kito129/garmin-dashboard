import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { prefsFromSetting, resolvePrefs, type SportChartPrefs } from "@/lib/charts/prefs";
import type { MetricKey } from "@/lib/metrics/stream-metrics";
import type { Sport } from "@/lib/metrics/sport";
import { settingKeys, settingQuery, useSaveSetting, type SettingValue } from "./use-settings";

const KEY = "charts.prefs";

/**
 * The saved chart choices for one sport, resolved against the metrics the activity recorded. With nothing saved they
 * are the defaults: stacked view, every recorded metric in the standard order, the normal height. `save` stores the
 * choices for this sport and keeps the other sports' as they are. The panels change at once: the new value goes into
 * the cache before the request, and the previous one comes back if the request fails.
 */
export function useChartPrefs(sport: Sport, recorded: MetricKey[]) {
  const { data, isPending } = useQuery(settingQuery(KEY));
  const queryClient = useQueryClient();
  const saveSetting = useSaveSetting(KEY);
  const all = useMemo(() => prefsFromSetting(data?.value), [data?.value]);
  // A new array each render would make `prefs` change each render, so key it by its content.
  const recordedKey = recorded.join(",");
  const prefs = useMemo(
    () => resolvePrefs(all[sport], recordedKey ? (recordedKey.split(",") as MetricKey[]) : []),
    [all, sport, recordedKey],
  );
  const save = (next: SportChartPrefs) => {
    const queryKey = settingKeys.detail(KEY);
    // Read the cache, not the render's `all`: two quick saves then build on each other instead of the older render.
    // With nothing cached yet, "nothing saved" is the value to go back to (setQueryData ignores undefined).
    const previous = queryClient.getQueryData<SettingValue>(queryKey) ?? { key: KEY, value: null };
    const value = { ...prefsFromSetting(previous?.value), [sport]: next };
    // A read still in flight would otherwise land after this and bring the old value back.
    void queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<SettingValue>(queryKey, { key: KEY, value });
    // `mutateAsync` so the old value comes back even if the component is gone by the time the request fails.
    saveSetting.mutateAsync(value).catch(() => queryClient.setQueryData<SettingValue>(queryKey, previous));
  };
  return { prefs, isPending, save };
}
