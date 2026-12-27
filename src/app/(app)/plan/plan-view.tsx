"use client";

import { CalendarPlus, Flag, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { PlanCalendar, ViewSwitch } from "@/components/plan/calendar-view";
import { GenerationBanner } from "@/components/plan/generation-banner";
import { GoalDialog } from "@/components/plan/goal-dialog";
import { GoalsList } from "@/components/plan/goals-list";
import { InjuriesCard } from "@/components/plan/injury-card";
import { PendingProposals } from "@/components/plan/proposal-card";
import { WeekView } from "@/components/plan/week-view";
import { FitnessCard } from "@/components/training/fitness-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { type PlanAction, useChangePlanStatus, usePlanning } from "@/hooks/use-plans";
import { todayLocal } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";
import { formatDate } from "@/lib/metrics/units";
import { defaultAnchor, type CalendarView } from "@/lib/training/calendar";
import type { PlanningOverview } from "@/lib/contract/plans";
import type { Plan } from "@/lib/contract/plans";
import type { PlanSkeleton } from "@/lib/training/skeleton";
import { PlanOverview } from "./plan-overview";
import { ProgressTab } from "@/components/plan/progress-tab";

const STATUS_LABEL: Record<Plan["status"], string> = { draft: "Draft", active: "Active", archived: "Archived" };

function usePlanAction() {
  const router = useRouter();
  const change = useChangePlanStatus();
  return {
    ...change,
    mutate: (vars: { id: number; action: PlanAction }) =>
      change.mutate(vars, {
        onSuccess: () => {
          if (vars.action === "delete") router.push("/plan");
          toast.success(
            vars.action === "activate"
              ? "Plan activated"
              : vars.action === "archive"
                ? "Plan archived"
                : "Plan deleted",
          );
        },
      }),
  };
}

function PlanList({ plans, title }: { plans: Plan[]; title: string }) {
  const action = usePlanAction();
  if (!plans.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y text-sm">
          {plans.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <Link href={`/plan?plan=${p.id}`} className="font-medium hover:underline">
                {p.name}
              </Link>
              <span className="text-muted-foreground">
                {formatDate(p.startDate)} → {formatDate(p.endDate)}
              </span>
              <span className="ml-auto flex gap-1">
                {p.status === "draft" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={action.isPending}
                    onClick={() => action.mutate({ id: p.id, action: "activate" })}
                  >
                    Activate
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function NoPlan({ data }: { data: PlanningOverview }) {
  const upcoming = data.goals.filter((g) => g.eventDate >= todayLocal());
  return (
    <>
      <PageHeader title="Plan" description="Training plans and the goals you train for" />
      <div className="flex flex-col gap-4 p-4">
        <Card>
          <CardHeader>
            <CardTitle>No active plan</CardTitle>
            <CardDescription>
              Write a plan week by week, or build one toward a goal. Planned workouts are checked against what you
              actually did.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/plan/new">
                <CalendarPlus />
                Create a plan
              </Link>
            </Button>
            <GoalDialog
              trigger={
                <Button variant="outline">
                  <Flag />
                  Add a goal
                </Button>
              }
            />
          </CardContent>
        </Card>
        <PlanList plans={data.plans.filter((p) => p.status === "draft")} title="Drafts" />
        {upcoming.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Upcoming goals</CardTitle>
            </CardHeader>
            <CardContent>
              <GoalsList goals={upcoming} withPlanLink />
            </CardContent>
          </Card>
        )}
        <FitnessCard />
        <PlanList plans={data.plans.filter((p) => p.status === "archived")} title="Past plans" />
      </div>
    </>
  );
}

export function PlanView({ selectedId }: { selectedId: number | null }) {
  const { data, isLoading } = usePlanning();
  const [tab, setTab] = useLocalStorage<string>("plan.tab", "week");
  const [weekChoice, setWeek] = useState<string | null>(null);
  const [calendarView, setCalendarView] = useLocalStorage<CalendarView>("plan.calendarView", "week");
  const action = usePlanAction();

  if (isLoading || !data) {
    return (
      <>
        <PageHeader title="Plan" />
        <div className="p-4">
          <Skeleton className="h-96 w-full" />
        </div>
      </>
    );
  }

  const plan = (selectedId ? data.plans.find((p) => p.id === selectedId) : null) ?? data.active;
  if (!plan) return <NoPlan data={data} />;
  const goal = plan.goalId ? data.goals.find((g) => g.id === plan.goalId) : null;
  // A plan that has not started yet opens on its first week.
  const week = weekChoice ?? defaultAnchor(todayLocal(), plan.startDate);
  const view: CalendarView = calendarView === "4w" || calendarView === "month" ? calendarView : "week";
  const viewSwitch = <ViewSwitch value={view} onChange={setCalendarView} />;

  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2">
            {plan.name}
            {plan.status !== "active" && <Badge variant="secondary">{STATUS_LABEL[plan.status]}</Badge>}
          </span>
        }
        description={
          <>
            {formatDate(plan.startDate)} → {formatDate(plan.endDate)}
            {goal && ` · toward ${goal.name} (${formatDate(goal.eventDate)})`}
          </>
        }
      >
        {plan.status === "draft" && (
          <Button
            size="sm"
            disabled={action.isPending}
            onClick={() => action.mutate({ id: plan.id, action: "activate" })}
          >
            Activate
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="outline" className="size-8" aria-label="Plan menu">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href="/plan/new">New plan</Link>
            </DropdownMenuItem>
            {data.plans.length > 1 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Open another plan</DropdownMenuLabel>
                {data.plans
                  .filter((p) => p.id !== plan.id)
                  .map((p) => (
                    <DropdownMenuItem key={p.id} asChild>
                      <Link href={`/plan?plan=${p.id}`}>
                        {p.name} <span className="ml-auto text-xs text-muted-foreground">{STATUS_LABEL[p.status]}</span>
                      </Link>
                    </DropdownMenuItem>
                  ))}
              </>
            )}
            <DropdownMenuSeparator />
            {plan.status === "active" && (
              <DropdownMenuItem onSelect={() => action.mutate({ id: plan.id, action: "archive" })}>
                Archive
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              className="text-destructive"
              onSelect={() =>
                window.confirm(`Delete “${plan.name}” and all its workouts?`) &&
                action.mutate({ id: plan.id, action: "delete" })
              }
            >
              Delete plan
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      <div className="flex flex-col gap-4 p-4">
        <GenerationBanner plan={plan} />
        <PendingProposals planId={plan.id} />
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="week">Week</TabsTrigger>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="progress">Progress</TabsTrigger>
            <TabsTrigger value="goals">Goals</TabsTrigger>
          </TabsList>
          <TabsContent value="week" className="mt-4">
            {view === "week" ? (
              <WeekView
                planId={plan.id}
                weekStart={periodStart(week, "week")}
                onWeekChange={setWeek}
                skeleton={plan.skeleton as PlanSkeleton | null}
                viewSwitch={viewSwitch}
              />
            ) : (
              <PlanCalendar
                planId={plan.id}
                view={view}
                anchor={week}
                onAnchorChange={setWeek}
                onOpenWeek={(w) => {
                  setWeek(w);
                  setCalendarView("week");
                }}
                skeleton={plan.skeleton as PlanSkeleton | null}
                viewSwitch={viewSwitch}
              />
            )}
          </TabsContent>
          <TabsContent value="overview" className="mt-4">
            <PlanOverview plan={plan} goal={goal ?? null} goals={data.goals} />
          </TabsContent>
          <TabsContent value="progress" className="mt-4">
            <ProgressTab planId={plan.id} onShowGoals={() => setTab("goals")} />
          </TabsContent>
          <TabsContent value="goals" className="mt-4 flex flex-col gap-4">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle>Goals</CardTitle>
                  <CardDescription>Races and events you train for.</CardDescription>
                </div>
                <GoalDialog
                  trigger={
                    <Button size="sm" variant="outline">
                      <Flag />
                      Add a goal
                    </Button>
                  }
                />
              </CardHeader>
              <CardContent>
                <GoalsList goals={data.goals} withPlanLink />
              </CardContent>
            </Card>
            <InjuriesCard />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
