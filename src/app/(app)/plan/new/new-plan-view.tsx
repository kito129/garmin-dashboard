"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { usePlanning, useRefreshPlanning } from "@/hooks/use-planning";
import { fetchJson } from "@/lib/api";
import { addDays, todayLocal } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";
import type { PlanningOverview } from "@/lib/queries/planning";
import type { Plan } from "@/lib/queries/plans";
import { planInput } from "@/lib/training/plan-schemas";
import { BuildPlanForm } from "./build-plan-form";

const nextMonday = () => addDays(periodStart(todayLocal(), "week"), 7);

function NewPlanForm({ data, goalId }: { data: PlanningOverview; goalId: number | null }) {
  const router = useRouter();
  const refresh = useRefreshPlanning();
  const goals = data.goals.filter((g) => g.eventDate > todayLocal());
  const initialGoal = goals.find((g) => g.id === goalId) ?? null;
  const [form, setForm] = useState(() => ({
    name: initialGoal ? `Toward ${initialGoal.name}` : "My plan",
    goalId: initialGoal ? String(initialGoal.id) : "none",
    startDate: nextMonday(),
    endDate: initialGoal?.eventDate ?? addDays(nextMonday(), 8 * 7 - 1),
    activate: !data.active,
  }));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const payload = {
    name: form.name,
    goalId: form.goalId === "none" ? null : Number(form.goalId),
    startDate: form.startDate,
    endDate: form.endDate,
  };
  const parsed = planInput.safeParse(payload);

  const create = useMutation({
    mutationFn: () =>
      fetchJson<Plan>("/api/plans", { method: "POST", body: JSON.stringify({ ...payload, activate: form.activate }) }),
    onSuccess: (plan) => {
      refresh();
      router.push(`/plan?plan=${plan.id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const chooseGoal = (value: string) => {
    const goal = goals.find((g) => String(g.id) === value);
    set({
      goalId: value,
      ...(goal
        ? {
            endDate: goal.eventDate,
            name: form.name === "My plan" || form.name.startsWith("Toward ") ? `Toward ${goal.name}` : form.name,
          }
        : {}),
    });
  };

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Start an empty plan</CardTitle>
        <CardDescription>Then add workouts day by day in the week view.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="plan-name">Name</Label>
          <Input id="plan-name" maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label>Goal</Label>
          <Select value={form.goalId} onValueChange={chooseGoal}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No goal</SelectItem>
              {goals.map((g) => (
                <SelectItem key={g.id} value={String(g.id)}>
                  {g.name} · {g.eventDate}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="plan-start">Starts</Label>
          <Input
            id="plan-start"
            type="date"
            value={form.startDate}
            onChange={(e) => set({ startDate: e.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="plan-end">Ends</Label>
          <Input id="plan-end" type="date" value={form.endDate} onChange={(e) => set({ endDate: e.target.value })} />
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <Switch size="sm" checked={form.activate} onCheckedChange={(activate) => set({ activate })} />
          Make it the active plan{data.active ? ` (archives “${data.active.name}”)` : ""}
        </label>
        {!parsed.success && <p className="text-sm text-destructive sm:col-span-2">{parsed.error.issues[0]?.message}</p>}
        <div className="flex gap-2 sm:col-span-2">
          <Button disabled={!parsed.success || create.isPending} onClick={() => create.mutate()}>
            Create plan
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/plan">Cancel</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function NewPlanView({ goalId }: { goalId: number | null }) {
  const { data } = usePlanning();
  const [tab, setTab] = useLocalStorage<string>("plan.new.tab", "build");
  return (
    <>
      <PageHeader title="New plan" description="A calendar of planned workouts, optionally toward a goal" />
      <div className="p-4">
        {data ? (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="build">Build toward a goal</TabsTrigger>
              <TabsTrigger value="empty">Start empty</TabsTrigger>
            </TabsList>
            <TabsContent value="build" className="mt-4">
              <BuildPlanForm data={data} goalId={goalId} />
            </TabsContent>
            <TabsContent value="empty" className="mt-4">
              <NewPlanForm data={data} goalId={goalId} />
            </TabsContent>
          </Tabs>
        ) : (
          <Skeleton className="h-80 w-full max-w-2xl" />
        )}
      </div>
    </>
  );
}
