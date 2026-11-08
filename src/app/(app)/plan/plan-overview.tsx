"use client";

import { InjuryRiskCard } from "@/components/plan/injury-card";
import { PlanTotalsCard } from "@/components/plan/plan-totals-card";
import { PlanWeeksCard } from "@/components/plan/plan-weeks-card";
import { ProjectionChart } from "@/components/plan/projection-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlanSummary } from "@/hooks/use-planning";
import { daysBetween, todayLocal } from "@/lib/dates";
import { formatDate } from "@/lib/metrics/units";
import type { Goal, Plan } from "@/lib/queries/plans";

const SOURCE_LABEL: Record<Plan["source"], string> = { manual: "Written by hand", template: "Built from a template", ai: "Built with the AI coach" };

export function PlanOverview({ plan, goal }: { plan: Plan; goal: Goal | null }) {
  const weeks = Math.ceil((daysBetween(plan.startDate, plan.endDate) + 1) / 7);
  const left = daysBetween(todayLocal(), plan.endDate);
  const { data: summary, isError } = usePlanSummary(plan.id);
  return (
    <div className="flex flex-col gap-4">
      {summary ? (
        <>
          <PlanTotalsCard summary={summary} weekCount={weeks} />
          <PlanWeeksCard summary={summary} raceName={goal?.name} />
        </>
      ) : isError ? (
        <p className="text-muted-foreground text-sm">Could not load the plan summary.</p>
      ) : (
        <Skeleton className="h-64 w-full" />
      )}
      <InjuryRiskCard />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>About this plan</CardTitle>
            <CardDescription>{SOURCE_LABEL[plan.source]}</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Dates</dt>
              <dd>
                {formatDate(plan.startDate)} → {formatDate(plan.endDate)} · {weeks} weeks
              </dd>
              <dt className="text-muted-foreground">Remaining</dt>
              <dd>{left < 0 ? "Finished" : left === 0 ? "Ends today" : `${left} days`}</dd>
              {goal && (
                <>
                  <dt className="text-muted-foreground">Goal</dt>
                  <dd>
                    {goal.name} · {formatDate(goal.eventDate)}
                  </dd>
                </>
              )}
            </dl>
            {plan.rationale && <p className="text-muted-foreground mt-4 text-sm whitespace-pre-line">{plan.rationale}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Fitness, fatigue and form</CardTitle>
            <CardDescription>So far, and where the planned sessions would take you{goal ? " by race day" : ""}.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProjectionChart planId={plan.id} raceName={goal?.name} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
