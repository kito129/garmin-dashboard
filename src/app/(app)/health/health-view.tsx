"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { fetchJson } from "@/lib/api";
import type { HealthDay } from "@/lib/queries/health";
import { ActivityBody } from "./health-activity";
import { Heart } from "./health-heart";
import { Hrv } from "./health-hrv";
import { Overview } from "./health-overview";
import { Sleep } from "./health-sleep";
import { StressBattery } from "./health-stress";

const RANGES = { "30": "Last 30 days", "90": "Last 90 days", "180": "Last 6 months", "365": "Last 12 months" } as const;
type Range = keyof typeof RANGES;

export function HealthView() {
  const [range, setRange] = useLocalStorage<Range>("health.range", "90");
  const [tab, setTab] = useLocalStorage<string>("health.tab", "overview");
  const {
    data = [],
    isLoading,
    isFetching,
  } = useQuery({
    queryKey: ["health", range],
    queryFn: () => fetchJson<HealthDay[]>(`/api/health?days=${range}`),
    placeholderData: (previous) => previous,
  });

  return (
    <>
      <PageHeader title="Health" description="Daily wellness data from Garmin Connect">
        <Select value={range} onValueChange={(value) => setRange(value as Range)}>
          <SelectTrigger className="w-40" aria-label="Date range">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(RANGES).map(([key, label]) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PageHeader>
      <div className="p-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-4 flex-wrap">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="sleep">Sleep</TabsTrigger>
            <TabsTrigger value="hrv">HRV</TabsTrigger>
            <TabsTrigger value="heart">Heart</TabsTrigger>
            <TabsTrigger value="stress">Stress &amp; Body Battery</TabsTrigger>
            <TabsTrigger value="body">Activity &amp; body</TabsTrigger>
          </TabsList>
          {isLoading ? (
            <Skeleton className="h-96 w-full" />
          ) : (
            // Refetching keeps the previous charts, slightly dimmed, instead of flashing a skeleton.
            <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"}>
              <TabsContent value="overview">
                <Overview days={data} />
              </TabsContent>
              <TabsContent value="sleep">
                <Sleep days={data} />
              </TabsContent>
              <TabsContent value="hrv">
                <Hrv days={data} />
              </TabsContent>
              <TabsContent value="heart">
                <Heart days={data} />
              </TabsContent>
              <TabsContent value="stress">
                <StressBattery days={data} />
              </TabsContent>
              <TabsContent value="body">
                <ActivityBody days={data} />
              </TabsContent>
            </div>
          )}
        </Tabs>
      </div>
    </>
  );
}
