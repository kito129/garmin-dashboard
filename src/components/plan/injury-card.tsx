"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { HeartPulse, Pencil, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useDeleteInjury, useInjuries, useLogPain, useSaveInjury } from "@/hooks/use-injuries";
import { todayLocal } from "@/lib/dates";
import { formatDate, formatDistance } from "@/lib/metrics/units";
import { type Injury, injuryInput, painInput } from "@/lib/contract/injuries";
import { LIMITS, type RiskLevel } from "@/lib/training/injury-risk";
import { cn } from "@/lib/utils";

// The status colors of the chart palette (lib/chart-theme.ts), as Tailwind utilities.
const LEVEL_DOT: Record<RiskLevel, string> = {
  ok: "bg-status-done",
  watch: "bg-status-partial",
  high: "bg-status-missed",
};
const LEVEL_LABEL: Record<RiskLevel, string> = { ok: "On track", watch: "Watch it", high: "Hold back" };
const STATUS_LABEL = { active: "Active", returning: "Returning", resolved: "Resolved" } as const;
const SIDE_LABEL = { left: "left", right: "right", both: "both sides" } as const;

const injuryName = (i: Pick<Injury, "area" | "side" | "kind">) =>
  `${i.side && i.side !== "both" ? `${SIDE_LABEL[i.side]} ` : ""}${i.area}: ${i.kind}`;

// Signs that training is getting ahead of the body, and the limits that hold while recovering.
export function InjuryRiskCard() {
  const { data, isLoading } = useInjuries();
  if (isLoading || !data) return <Skeleton className="h-40 w-full" />;
  const { risk } = data;
  if (!risk.signals.length) return null;
  const max = risk.limits.maxNextRunM;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className={cn("size-2.5 rounded-full", LEVEL_DOT[risk.level])} aria-hidden />
          Injury risk · {LEVEL_LABEL[risk.level]}
        </CardTitle>
        <CardDescription>
          {risk.injury
            ? `Tighter limits while ${injuryName(risk.injury)} is ${risk.injury.status}.`
            : "Load signals from your own runs, with the usual limits."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {risk.signals.map((s) => (
            <li key={s.code} className="flex items-start gap-2">
              <span
                className={cn("mt-1.5 size-2 shrink-0 rounded-full", LEVEL_DOT[s.level])}
                aria-label={LEVEL_LABEL[s.level]}
              />
              <span className="min-w-0">
                <span className="text-muted-foreground">{s.label}</span> <b>{s.value}</b>
                {s.note && <span className="block text-xs text-muted-foreground">{s.note}</span>}
              </span>
            </li>
          ))}
        </ul>
        {max !== null && (
          <p className="text-xs text-muted-foreground">
            The next run can go up to <b className="text-foreground">{formatDistance(max)}</b> (the longest of the last
            30 days, {formatDistance(risk.limits.longest30M)}, plus {Math.round(LIMITS.returning.spikeHigh * 100)}%)
            {risk.limits.maxWeekDescentM !== null && (
              <>; keep the downhill of the week under {Math.round(risk.limits.maxWeekDescentM)} m</>
            )}
            .
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function InjuryForm({ injury, done }: { injury?: Injury; done: () => void }) {
  const save = useSaveInjury(injury?.id);
  const remove = useDeleteInjury(injury?.id);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isValid },
  } = useForm<z.input<typeof injuryInput>, unknown, z.output<typeof injuryInput>>({
    resolver: zodResolver(injuryInput),
    mode: "onTouched",
    defaultValues: {
      area: injury?.area ?? "knee",
      side: injury?.side ?? "left",
      kind: injury?.kind ?? "",
      startDate: injury?.startDate ?? todayLocal(),
      status: injury?.status ?? "active",
      notes: injury?.notes ?? "",
    },
  });
  return (
    <form
      className="contents"
      noValidate
      onSubmit={handleSubmit((values) =>
        save.mutate(
          { ...values, notes: values.notes || null },
          {
            onSuccess: () => {
              done();
              toast.success(injury ? "Injury saved" : "Injury added");
            },
          },
        ),
      )}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field data-invalid={!!errors.area}>
          <FieldLabel htmlFor="inj-area">Area</FieldLabel>
          <Input id="inj-area" maxLength={40} aria-invalid={!!errors.area} {...register("area")} />
          <FieldError errors={[errors.area]} />
        </Field>
        <Field data-invalid={!!errors.side}>
          <FieldLabel htmlFor="inj-side">Side</FieldLabel>
          <Controller
            control={control}
            name="side"
            render={({ field }) => (
              <Select value={field.value ?? undefined} onValueChange={field.onChange}>
                <SelectTrigger id="inj-side" ref={field.ref} onBlur={field.onBlur} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["left", "right", "both"] as const).map((s) => (
                    <SelectItem key={s} value={s}>
                      {SIDE_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FieldError errors={[errors.side]} />
        </Field>
        <Field className="sm:col-span-2" data-invalid={!!errors.kind}>
          <FieldLabel htmlFor="inj-kind">What is it</FieldLabel>
          <Input
            id="inj-kind"
            maxLength={80}
            placeholder="e.g. iliotibial band syndrome"
            aria-invalid={!!errors.kind}
            {...register("kind")}
          />
          <FieldError errors={[errors.kind]} />
        </Field>
        <Field data-invalid={!!errors.startDate}>
          <FieldLabel htmlFor="inj-start">Since</FieldLabel>
          <Input id="inj-start" type="date" aria-invalid={!!errors.startDate} {...register("startDate")} />
          <FieldError errors={[errors.startDate]} />
        </Field>
        <Field data-invalid={!!errors.status}>
          <FieldLabel htmlFor="inj-status">Status</FieldLabel>
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="inj-status" ref={field.ref} onBlur={field.onBlur} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["active", "returning", "resolved"] as const).map((s) => (
                    <SelectItem key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FieldError errors={[errors.status]} />
        </Field>
        <Field className="sm:col-span-2" data-invalid={!!errors.notes}>
          <FieldLabel htmlFor="inj-notes">Notes</FieldLabel>
          <Textarea id="inj-notes" rows={2} maxLength={2000} aria-invalid={!!errors.notes} {...register("notes")} />
          <FieldError errors={[errors.notes]} />
        </Field>
      </div>
      <DialogFooter>
        {injury && (
          <Button
            type="button"
            variant="ghost"
            className="mr-auto text-destructive"
            disabled={remove.isPending}
            onClick={() =>
              window.confirm("Delete this injury and its pain log?") && remove.mutate(undefined, { onSuccess: done })
            }
          >
            Delete
          </Button>
        )}
        <Button type="submit" disabled={!isValid || save.isPending}>
          {injury ? "Save" : "Add injury"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function InjuryDialog({ injury, trigger }: { injury?: Injury; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{injury ? "Edit injury" : "Add an injury"}</DialogTitle>
          <DialogDescription>
            While an injury is active or returning, plans hold back: no run longer than{" "}
            {Math.round(LIMITS.returning.spikeHigh * 100)}% over your longest of the last 30 days, and less downhill.
          </DialogDescription>
        </DialogHeader>
        <InjuryForm injury={injury} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

const SCALE = Array.from({ length: 11 }, (_, i) => String(i));

function PainForm({ injury, done }: { injury: Injury; done: () => void }) {
  const save = useLogPain(injury.id);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isValid },
  } = useForm<z.input<typeof painInput>, unknown, z.output<typeof painInput>>({
    resolver: zodResolver(painInput),
    mode: "onTouched",
    defaultValues: { date: todayLocal(), during: null, nextMorning: null, note: "" },
  });
  const scale = (name: "during" | "nextMorning", label: string) => (
    <Field data-invalid={!!errors[name]}>
      <FieldLabel htmlFor={`pain-${name}`}>{label}</FieldLabel>
      <Controller
        control={control}
        name={name}
        // The contract's refine reports on `during`; keep it in step when the other scale changes.
        rules={name === "nextMorning" ? { deps: ["during"] } : undefined}
        render={({ field }) => (
          <Select
            value={field.value == null ? "none" : String(field.value)}
            onValueChange={(v) => field.onChange(v === "none" ? null : Number(v))}
          >
            <SelectTrigger
              id={`pain-${name}`}
              ref={field.ref}
              onBlur={field.onBlur}
              aria-invalid={!!errors[name]}
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Not rated</SelectItem>
              {SCALE.map((n) => (
                <SelectItem key={n} value={n}>
                  {n} / 10
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
      <FieldError errors={[errors[name]]} />
    </Field>
  );
  return (
    <form
      className="contents"
      noValidate
      onSubmit={handleSubmit((values) =>
        save.mutate(
          { ...values, note: values.note || null },
          {
            onSuccess: () => {
              done();
              toast.success("Pain logged");
            },
          },
        ),
      )}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field className="sm:col-span-2" data-invalid={!!errors.date}>
          <FieldLabel htmlFor="pain-date">Day</FieldLabel>
          <Input id="pain-date" type="date" aria-invalid={!!errors.date} {...register("date")} />
          <FieldError errors={[errors.date]} />
        </Field>
        {scale("during", "During the activity")}
        {scale("nextMorning", "The morning after")}
        <Field className="sm:col-span-2" data-invalid={!!errors.note}>
          <FieldLabel htmlFor="pain-note">Note</FieldLabel>
          <Input
            id="pain-note"
            maxLength={500}
            placeholder="optional"
            aria-invalid={!!errors.note}
            {...register("note")}
          />
          <FieldError errors={[errors.note]} />
        </Field>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={!isValid || save.isPending}>
          Log pain
        </Button>
      </DialogFooter>
    </form>
  );
}

function PainDialog({ injury, trigger }: { injury: Injury; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log pain</DialogTitle>
          <DialogDescription>
            {injuryName(injury)}. Up to 2 out of 10 is fine; up to 4 can be trained through if it settles by the next
            morning.
          </DialogDescription>
        </DialogHeader>
        <PainForm injury={injury} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

export function InjuriesCard() {
  const { data, isLoading } = useInjuries();
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>Injuries</CardTitle>
          <CardDescription>
            Plans hold back while one is active or returning, and the coach takes them into account.
          </CardDescription>
        </div>
        <InjuryDialog
          trigger={
            <Button size="sm" variant="outline">
              <Plus />
              Add an injury
            </Button>
          }
        />
      </CardHeader>
      <CardContent>
        {isLoading || !data ? (
          <Skeleton className="h-16 w-full" />
        ) : !data.injuries.length ? (
          <p className="text-sm text-muted-foreground">No injuries logged.</p>
        ) : (
          <ul className="flex flex-col divide-y text-sm">
            {data.injuries.map((i) => {
              const latest = i.pain[0];
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <HeartPulse className="size-4 shrink-0 text-brand" aria-hidden />
                  <span className="font-medium">{injuryName(i)}</span>
                  <Badge variant={i.status === "resolved" ? "outline" : "secondary"}>{STATUS_LABEL[i.status]}</Badge>
                  <span className="text-muted-foreground">
                    since {formatDate(i.startDate)}
                    {i.endDate ? `, until ${formatDate(i.endDate)}` : ""}
                    {latest
                      ? ` · last pain ${Math.max(latest.during ?? 0, latest.nextMorning ?? 0)}/10 on ${formatDate(latest.date)}`
                      : ""}
                  </span>
                  <span className="ml-auto flex gap-1">
                    {i.status !== "resolved" && (
                      <PainDialog
                        injury={i}
                        trigger={
                          <Button size="sm" variant="outline">
                            Log pain
                          </Button>
                        }
                      />
                    )}
                    <InjuryDialog
                      key={`${i.id}-${i.updatedAt}`}
                      injury={i}
                      trigger={
                        <Button size="icon" variant="ghost" className="size-8" aria-label={`Edit ${injuryName(i)}`}>
                          <Pencil />
                        </Button>
                      }
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
