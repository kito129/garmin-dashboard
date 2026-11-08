import { GitCompareArrows } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { MAX_COMPARE, parseIds } from "@/lib/metrics/compare";
import { compareView } from "@/lib/queries/compare";
import { CompareView } from "./compare-view";

export const metadata: Metadata = { title: "Compare" };

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const ids = parseIds((await searchParams).ids);
  const view = compareView(ids);

  if (!view) {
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

  return <CompareView {...view} />;
}
