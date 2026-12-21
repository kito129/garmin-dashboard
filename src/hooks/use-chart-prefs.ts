import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";
import { prefsFromSetting, prefsToSave, resolvePrefs, type SportChartPrefs } from "@/lib/charts/prefs";
import { metricsFor, type MetricKey } from "@/lib/metrics/stream-metrics";
import type { Sport } from "@/lib/metrics/sport";
import { settingKeys, settingQuery, useSaveSetting, type SettingValue } from "./use-settings";

const KEY = "charts.prefs";

/**
 * The saved chart choices for one sport, resolved against the metrics the activity recorded. With nothing saved they
 * are the defaults: stacked view, every recorded metric in the standard order, the normal height. `save` takes
 * only the fields that changed, stores them in this sport's choices and keeps the other sports' as they are. The
 * panels change at once: the new value goes into the cache before the request, and if the request fails the
 * server's value is read again.
 */
export function useChartPrefs(sport: Sport, recorded: MetricKey[]) {
  const { data, isPending } = useQuery(settingQuery(KEY));
  const queryClient = useQueryClient();
  const saveSetting = useSaveSetting(KEY);
  const all = useMemo(() => prefsFromSetting(data?.value), [data?.value]);
  // A new array each render would make `prefs` change each render, so key it by its content.
  const recordedKey = recorded.join(",");
  const recordedList = useMemo(() => (recordedKey ? (recordedKey.split(",") as MetricKey[]) : []), [recordedKey]);
  const prefs = useMemo(() => resolvePrefs(all[sport], recordedList), [all, sport, recordedList]);
  const save = (patch: Partial<SportChartPrefs>) => {
    const queryKey = settingKeys.detail(KEY);
    // Read the cache, not the render's `all`: two quick saves then build on each other instead of the older render.
    const cached = queryClient.getQueryData<SettingValue>(queryKey);
    // Without the saved settings, a save would overwrite the other sports' choices.
    if (!cached) return;
    // A `visible` patch only lists what this activity recorded: merge it into the sport's saved list, not replace it.
    const standard = metricsFor(sport).map((metric) => metric.key);
    const current = prefsFromSetting(cached.value);
    const value = { ...current, [sport]: prefsToSave(current[sport], patch, recordedList, standard) };
    // A read still in flight would otherwise land after this and bring the old value back.
    void queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<SettingValue>(queryKey, { key: KEY, value });
    // On failure read the server's value again instead of restoring a snapshot: with two saves in flight a snapshot can
    // be the other save's unsaved value. `mutateAsync` so this also runs if the component is gone by then.
    saveSetting.mutateAsync(value).catch(() => {
      toast.error("Could not save the chart choice");
      void queryClient.invalidateQueries({ queryKey });
    });
  };
  return { prefs, isPending, save };
}
