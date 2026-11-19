"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { useCreatePlan, usePlanning } from "@/hooks/use-plans";
import { addDays, todayLocal } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";
import type { PlanningOverview } from "@/lib/contract/plans";
import { planCreate } from "@/lib/contract/plans";
import { BuildPlanForm } from "./build-plan-form";

const nextMonday = () => addDays(periodStart(todayLocal(), "week"), 7);

function NewPlanForm({ data, goalId }: { data: PlanningOverview; goalId: number | null }) {
  const router = useRouter();
  const goals = data.goals.filter((g) => g.eventDate > todayLocal());
  const initialGoal = goals.find((g) => g.id === goalId) ?? null;
  const {
    register,
    control,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors, isValid },
  } = useForm<z.input<typeof planCreate>, unknown, z.output<typeof planCreate>>({
    resolver: zodResolver(planCreate),
    mode: "onTouched",
    defaultValues: {
      name: initialGoal ? `Toward ${initialGoal.name}` : "My plan",
      goalId: initialGoal?.id ?? null,
      startDate: nextMonday(),
      endDate: initialGoal?.eventDate ?? addDays(nextMonday(), 8 * 7 - 1),
      activate: !data.active,
    },
  });

  const create = useCreatePlan();

  const chooseGoal = (goal: (typeof goals)[number] | undefined) => {
    if (!goal) return;
    const name = getValues("name");
    setValue("endDate", goal.eventDate, { shouldValidate: true });
    if (name === "My plan" || name.startsWith("Toward ")) {
      setValue("name", `Toward ${goal.name}`, { shouldValidate: true });
    }
  };

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Start an empty plan</CardTitle>
        <CardDescription>Then add workouts day by day in the week view.</CardDescription>
      </CardHeader>
      <form
        className="contents"
        noValidate
        onSubmit={handleSubmit((values) =>
          create.mutate(values, { onSuccess: (plan) => router.push(`/plan?plan=${plan.id}`) }),
        )}
      >
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Field className="sm:col-span-2" data-invalid={!!errors.name}>
            <FieldLabel htmlFor="plan-name">Name</FieldLabel>
            <Input id="plan-name" maxLength={80} aria-invalid={!!errors.name} {...register("name")} />
            <FieldError errors={[errors.name]} />
          </Field>
          <Field className="sm:col-span-2" data-invalid={!!errors.goalId}>
            <FieldLabel htmlFor="plan-goal">Goal</FieldLabel>
            <Controller
              control={control}
              name="goalId"
              render={({ field }) => (
                <Select
                  value={field.value == null ? "none" : String(field.value)}
                  onValueChange={(value) => {
                    field.onChange(value === "none" ? null : Number(value));
                    chooseGoal(goals.find((g) => String(g.id) === value));
                  }}
                >
                  <SelectTrigger id="plan-goal" ref={field.ref} onBlur={field.onBlur} className="w-full">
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
              )}
            />
            <FieldError errors={[errors.goalId]} />
          </Field>
          <Field data-invalid={!!errors.startDate}>
            <FieldLabel htmlFor="plan-start">Starts</FieldLabel>
            <Input
              id="plan-start"
              type="date"
              aria-invalid={!!errors.startDate}
              {...register("startDate", { deps: ["endDate"] })}
            />
            <FieldError errors={[errors.startDate]} />
          </Field>
          <Field data-invalid={!!errors.endDate}>
            <FieldLabel htmlFor="plan-end">Ends</FieldLabel>
            <Input id="plan-end" type="date" aria-invalid={!!errors.endDate} {...register("endDate")} />
            <FieldError errors={[errors.endDate]} />
          </Field>
          <Controller
            control={control}
            name="activate"
            render={({ field }) => (
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <Switch
                  size="sm"
                  ref={field.ref}
                  checked={field.value ?? false}
                  onCheckedChange={field.onChange}
                  onBlur={field.onBlur}
                />
                Make it the active plan{data.active ? ` (archives “${data.active.name}”)` : ""}
              </label>
            )}
          />
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={!isValid || create.isPending}>
              Create plan
            </Button>
            <Button type="button" variant="ghost" asChild>
              <Link href="/plan">Cancel</Link>
            </Button>
          </div>
        </CardContent>
      </form>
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
