"use client";

import { useQuery } from "@tanstack/react-query";
import { GitCompareArrows } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { compareQuery } from "@/hooks/use-compare";
import { ApiError, errorToast } from "@/lib/api";
import { MAX_COMPARE } from "@/lib/metrics/compare";
import { CompareView } from "./compare-view";

function CompareSkeleton() {
  return (
    <>
      <PageHeader title="Compare" />
      <div className="flex flex-col gap-4 p-4">
        <Skeleton className="h-10" />
        <Skeleton className="h-32" />
        <Skeleton className="h-64" />
      </div>
    </>
  );
}

export function ComparePage({ ids }: { ids: number[] }) {
  const { data, error } = useQuery(compareQuery(ids));

  // With no ids the query is disabled and keeps no data, so the picker shows; a 404 means none of the ids exist.
  if (ids.length === 0 || (data === undefined && error instanceof ApiError && error.status === 404)) {
    return (
      <>
        <PageHeader title="Compare" />
        <EmptyState icon={GitCompareArrows} title="Pick activities to compare">
          <p>
            Tick up to {MAX_COMPARE} activities in the list, or open an activity and use “Compare with similar” to put
            the same route side by side over time.
          </p>
          <Button asChild className="mt-4">
            <Link href="/activities">Go to activities</Link>
          </Button>
        </EmptyState>
      </>
    );
  }

  if (data === undefined) {
    if (error) {
      return (
        <>
          <PageHeader title="Compare" />
          <EmptyState icon={GitCompareArrows} title="Could not load the comparison">
            {errorToast(error).message}
          </EmptyState>
        </>
      );
    }
    return <CompareSkeleton />;
  }

  return <CompareView {...data} />;
}
