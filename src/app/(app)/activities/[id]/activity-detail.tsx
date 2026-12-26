"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink, GitCompareArrows, SearchX } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { APP_SHORT_NAME } from "@/components/brand";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SportLabel } from "@/components/sport";
import { StatTiles } from "@/components/stat-tiles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { activityQuery } from "@/hooks/use-activities";
import { ApiError, errorToast } from "@/lib/api";
import { MAX_COMPARE } from "@/lib/metrics/compare";
import { formatDate, formatDuration, formatSportSpeed } from "@/lib/metrics/units";
import { ActivityCharts } from "./activity-charts";
import { NotesCard, PadelScoreCard } from "./annotations";
import { AskCoachButton } from "./ask-coach-button";
import { CoachCard } from "./coach-card";
import { LapsTable, ZonesCard } from "./sections";

function ActivitySkeleton() {
  return (
    <>
      <PageHeader title={<Skeleton className="h-5 w-48" />} />
      <div className="flex flex-col gap-4 p-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-32" />
        <Skeleton className="h-64" />
      </div>
    </>
  );
}

export function ActivityDetail({ id }: { id: number }) {
  // A non-numeric segment (/activities/abc) cannot match an activity, so it is not fetched.
  const validId = Number.isSafeInteger(id) && id > 0;
  const { data: view, error } = useQuery({ ...activityQuery(id), enabled: validId });
  const name = view?.activity.name;

  // The page's static title is "Activity"; once loaded, show the name in the same format as the title template.
  useEffect(() => {
    if (name) document.title = `${name} · ${APP_SHORT_NAME}`;
  }, [name]);

  if (view === undefined) {
    if (!validId || (error instanceof ApiError && error.status === 404)) {
      return (
        <>
          <PageHeader title="Activity" />
          <EmptyState icon={SearchX} title="Activity not found">
            <p>There is no activity with this id in the dashboard.</p>
            <Button asChild className="mt-4">
              <Link href="/activities">Go to activities</Link>
            </Button>
          </EmptyState>
        </>
      );
    }
    if (error) {
      return (
        <>
          <PageHeader title="Activity" />
          <EmptyState icon={SearchX} title="Could not load the activity">
            {errorToast(error).message}
          </EmptyState>
        </>
      );
    }
    return <ActivitySkeleton />;
  }

  const { activity: a, streams, laps, bestEfforts, similarIds } = view;
  const sport = a.sport;
  const compareIds = [a.id, ...similarIds.slice(0, MAX_COMPARE - 1)];

  return (
    <>
      <PageHeader
        title={a.name || "Untitled activity"}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2">
            <SportLabel sport={sport} typeKey={a.typeKey} />
            <span>· {formatDate(a.startLocal, true)}</span>
            {a.locationName && <span>· {a.locationName}</span>}
          </span>
        }
      >
        {similarIds.length > 0 && (
          <Button size="sm" asChild>
            <Link href={`/compare?ids=${compareIds.join(",")}`}>
              <GitCompareArrows />
              Compare with similar ({similarIds.length})
            </Link>
          </Button>
        )}
        <AskCoachButton activityId={a.id} />
        <Button variant="outline" size="sm" asChild>
          <a href={`https://connect.garmin.com/modern/activity/${a.id}`} target="_blank" rel="noreferrer">
            <ExternalLink />
            Garmin Connect
          </a>
        </Button>
      </PageHeader>

      <div className="flex flex-col gap-4 p-4">
        <StatTiles stats={view.stats} />

        <CoachCard activityId={a.id} initial={view.insight} />

        <div className={`grid gap-4 ${sport === "racket" ? "lg:grid-cols-2" : ""}`}>
          {sport === "racket" && <PadelScoreCard activityId={a.id} initial={view.padel} />}
          <NotesCard activityId={a.id} initial={view.note} />
        </div>

        {view.description && (
          <p className="border-l-2 pl-3 text-sm whitespace-pre-line text-muted-foreground">{view.description}</p>
        )}

        {streams ? (
          <ActivityCharts
            streams={streams}
            sport={sport}
            typeKey={a.typeKey}
            distanceM={a.distanceM}
            hrZones={view.hrZones}
            laps={laps}
          />
        ) : (
          <Card>
            <CardContent className="py-6 text-sm text-muted-foreground">
              {a.fitStatus === "pending"
                ? "Detailed data is still downloading; it appears after the next sync."
                : "No detailed recording is available for this activity (for example an imported GPX)."}
            </CardContent>
          </Card>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          {view.hrZones && (
            <ZonesCard title="Heart rate zones" zones={view.hrZones} unit="bpm" color="var(--metric-hr)" />
          )}
          {view.powerZones && (
            <ZonesCard title="Power zones" zones={view.powerZones} unit="W" color="var(--metric-power)" />
          )}
          {bestEfforts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Best efforts in this run</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {bestEfforts.map(({ label, seconds, meters }) => {
                    return (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="font-semibold">{formatDuration(seconds)}</dd>
                        <dd className="text-xs text-muted-foreground">
                          {formatSportSpeed("running", meters / seconds)}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </CardContent>
            </Card>
          )}
        </div>

        {laps.length > 1 && <LapsTable laps={laps} sport={sport} />}
      </div>
    </>
  );
}
