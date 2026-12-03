"use client";

import { useQuery } from "@tanstack/react-query";
import { SearchX } from "lucide-react";
import type { ReactNode } from "react";
import { DistributionTab } from "@/components/analysis/distribution-tab";
import { ExplorerTab } from "@/components/analysis/explorer-tab";
import { PaceHrTab } from "@/components/analysis/pace-hr-tab";
import { SummaryTab } from "@/components/analysis/summary-tab";
import { TrainingTab } from "@/components/analysis/training-tab";
import { VolumeTab } from "@/components/analysis/volume-tab";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { RangeSelect } from "@/components/training/range-select";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { analysisQuery } from "@/hooks/use-analysis";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { errorToast } from "@/lib/api";
import { DISTANCE_BINS_KM, RUN_FILTERS, type RunAnalysis, type RunFilter } from "@/lib/contract/analysis";
import { todayLocal } from "@/lib/dates";
import { isRangeKey, type RangeKey, rangeFrom } from "@/lib/metrics/range";

const RUN_LABELS: Record<RunFilter, string> = { all: "All runs", road: "Road", trail: "Trail" };
const TABS = ["summary", "volume", "pace-hr", "distribution", "training", "explorer"] as const;

export function AnalysisView() {
  const [storedRange, setRange] = useLocalStorage<RangeKey>("analysis.range", "12");
  const [storedRun, setRun] = useLocalStorage<RunFilter>("analysis.run", "all");
  const [storedShort, setExcludeShort] = useLocalStorage<boolean>("analysis.excludeShort", true);
  const [storedTab, setTab] = useLocalStorage<string>("analysis.tab", "summary");
  const [storedBin, setBinKm] = useLocalStorage<number>("analysis.binKm", 2);
  const binKm = DISTANCE_BINS_KM.find((b) => b === storedBin) ?? 2;
  const range = isRangeKey(storedRange) ? storedRange : "12";
  const run = RUN_FILTERS.includes(storedRun) ? storedRun : "all";
  const tab = TABS.find((t) => t === storedTab) ?? "summary";
  const excludeShort = storedShort !== false;
  const today = todayLocal();
  const params = { from: rangeFrom(range, today), to: today, run, excludeShort };
  const { data, error, isPlaceholderData } = useQuery(analysisQuery({ ...params, binKm }));

  // The tabs that read the whole `/api/analysis` payload share its loading and error states.
  const loaded = (render: (data: RunAnalysis) => ReactNode) =>
    error && data === undefined ? (
      <EmptyState icon={SearchX} title="Could not load the analysis">
        {errorToast(error).message}
      </EmptyState>
    ) : !data ? (
      <Skeleton className="h-96 w-full" />
    ) : (
      <div className={isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}>{render(data)}</div>
    );

  return (
    <>
      <PageHeader title="Analysis" description="Volume, pace and heart rate of your runs" />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <RangeSelect value={range} onChange={setRange} />
          <Select value={run} onValueChange={(value) => setRun(value as RunFilter)}>
            <SelectTrigger className="w-32" aria-label="Run type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RUN_FILTERS.map((key) => (
                <SelectItem key={key} value={key}>
                  {RUN_LABELS[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Switch id="exclude-short" size="sm" checked={excludeShort} onCheckedChange={setExcludeShort} />
            <Label htmlFor="exclude-short">Hide runs under 2 km</Label>
          </div>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="summary">Summary</TabsTrigger>
            <TabsTrigger value="volume">Volume</TabsTrigger>
            <TabsTrigger value="pace-hr">Pace &amp; HR</TabsTrigger>
            <TabsTrigger value="distribution">Distribution</TabsTrigger>
            <TabsTrigger value="training">Training</TabsTrigger>
            <TabsTrigger value="explorer">Explorer</TabsTrigger>
          </TabsList>
          <TabsContent value="summary">
            {loaded((d) => (
              <SummaryTab data={d} />
            ))}
          </TabsContent>
          <TabsContent value="volume">
            {loaded((d) => (
              <VolumeTab data={d} />
            ))}
          </TabsContent>
          <TabsContent value="pace-hr">
            <PaceHrTab params={params} />
          </TabsContent>
          <TabsContent value="distribution">
            {loaded((d) => (
              <DistributionTab data={d} binKm={binKm} onBinKm={setBinKm} />
            ))}
          </TabsContent>
          <TabsContent value="training">
            {loaded((d) => (
              <TrainingTab data={d} />
            ))}
          </TabsContent>
          <TabsContent value="explorer">
            <ExplorerTab params={params} />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
