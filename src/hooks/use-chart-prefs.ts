import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { prefsFromSetting, resolvePrefs, type SportChartPrefs } from "@/lib/charts/prefs";
import type { MetricKey } from "@/lib/metrics/stream-metrics";
import type { Sport } from "@/lib/metrics/sport";
import { settingQuery, useSaveSetting } from "./use-settings";

const KEY = "charts.prefs";

/**
 * The saved chart choices for one sport, resolved against the metrics the activity recorded. With nothing saved they
 * are the defaults: stacked view, every recorded metric in the standard order, the normal height. `save` stores the
 * choices for this sport and keeps the other sports' as they are.
 */
export function useChartPrefs(sport: Sport, recorded: MetricKey[]) {
  const { data, isPending } = useQuery(settingQuery(KEY));
  const save = useSaveSetting(KEY);
  const all = useMemo(() => prefsFromSetting(data?.value), [data?.value]);
  // A new array each render would make `prefs` change each render, so key it by its content.
  const recordedKey = recorded.join(",");
  const prefs = useMemo(
    () => resolvePrefs(all[sport], recordedKey ? (recordedKey.split(",") as MetricKey[]) : []),
    [all, sport, recordedKey],
  );
  return { prefs, isPending, save: (next: SportChartPrefs) => save.mutate({ ...all, [sport]: next }) };
}
