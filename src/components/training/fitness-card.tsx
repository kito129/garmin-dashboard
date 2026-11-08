"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { FITNESS_KEY, useFitness } from "@/hooks/use-data";
import { fetchJson } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import { formatDistance, formatDuration } from "@/lib/metrics/units";
import type { FitnessSnapshot } from "@/lib/training/fitness";
import { PACE_ZONES, type PaceZone } from "@/lib/training/vdot";

const PACE_LABELS: Record<PaceZone, { name: string; use: string }> = {
  E: { name: "Easy", use: "easy and long runs, recovery" },
  M: { name: "Marathon", use: "marathon-pace blocks" },
  T: { name: "Threshold", use: "tempo runs, cruise intervals" },
  I: { name: "Interval", use: "3–5 min repeats" },
  R: { name: "Repetition", use: "short fast repeats, strides" },
};

const pace = (mps: number) => formatDuration(1000 / mps);
const CONFIDENCE: Record<string, string> = {
  high: "from a race",
  medium: "from a best split in a training run",
  low: "older than 120 days",
};

function VdotDialog({ current }: { current: FitnessSnapshot["vdot"] }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(current ? current.value.toFixed(1) : "");
  const [note, setNote] = useState("");
  const done = () => {
    setOpen(false);
    void queryClient.invalidateQueries({ queryKey: FITNESS_KEY });
  };
  const save = useMutation({
    mutationFn: () =>
      fetchJson("/api/settings/training.vdot", {
        method: "PUT",
        body: JSON.stringify({ value: { value: Number(value), note: note || null, setAt: todayLocal() } }),
      }),
    onSuccess: done,
    onError: (e) => toast.error(e.message),
  });
  const reset = useMutation({
    mutationFn: () => fetchJson("/api/settings/training.vdot", { method: "DELETE" }),
    onSuccess: done,
  });
  const valid = Number(value) >= 25 && Number(value) <= 85;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Pencil />
          Set VDOT
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set your VDOT</DialogTitle>
          <DialogDescription>
            Use it when the estimate is off, for example after a race on the trails or a long break. Paces, predictions
            and training plans then use this value.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="vdot-value">VDOT (25–85)</Label>
            <Input
              id="vdot-value"
              type="number"
              inputMode="decimal"
              step="0.5"
              min={25}
              max={85}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="vdot-note">Note (optional)</Label>
            <Input
              id="vdot-note"
              maxLength={200}
              placeholder="e.g. from the Warsaw half, March"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          {current?.manual && (
            <Button variant="ghost" className="mr-auto" disabled={reset.isPending} onClick={() => reset.mutate()}>
              Use the estimate again
            </Button>
          )}
          <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FitnessCard() {
  const { data, isLoading } = useFitness();
  const vdot = data?.vdot ?? null;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>Running fitness</CardTitle>
          <CardDescription>
            VDOT from your best recent race or flat-road best split, with Jack Daniels&apos; race predictions and
            training paces.
          </CardDescription>
        </div>
        {data && <VdotDialog current={vdot} />}
      </CardHeader>
      <CardContent>
        {isLoading || !data ? (
          <Skeleton className="h-48 w-full" />
        ) : !vdot ? (
          <p className="text-sm text-muted-foreground">
            No race or flat run with a best split in the last year. Set a VDOT to get paces and predictions.
          </p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(12rem,1fr)_1fr_1.4fr]">
            <div className="flex flex-col gap-1">
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-semibold tabular-nums">{vdot.value.toFixed(1)}</span>
                <Badge variant={vdot.manual ? "default" : "secondary"}>
                  {vdot.manual ? "set by you" : vdot.confidence}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {vdot.manual ? (
                  "Set manually."
                ) : vdot.source ? (
                  <>
                    {CONFIDENCE[vdot.confidence]}:{" "}
                    <Link href={`/activities/${vdot.source.activityId}`} className="text-foreground hover:underline">
                      {vdot.source.name ?? "run"}
                    </Link>{" "}
                    on {vdot.source.date}, {formatDistance(vdot.source.distanceM)} in{" "}
                    {formatDuration(vdot.source.timeS)}.
                  </>
                ) : null}
              </p>
              {vdot.detraining && (
                <p className="text-sm text-muted-foreground">
                  Lowered from {vdot.measured.toFixed(1)} after {vdot.detraining.gapDays} days without running.
                </p>
              )}
              {data.zones && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Watch HR zones:{" "}
                  {data.zones.hrBounds
                    .slice(0, -1)
                    .map((b, i) => `Z${i + 1} ${b}`)
                    .join(" · ")}{" "}
                  · max {data.zones.maxHr ?? "–"}
                  {data.zones.thresholdHr ? ` · threshold ${data.zones.thresholdHr}` : ""} bpm
                </p>
              )}
            </div>

            <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1.5 text-sm">
              <dt className="col-span-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Race predictions
              </dt>
              {data.predictions.map((p) => (
                <div key={p.label} className="contents">
                  <dt className="text-muted-foreground">{p.label}</dt>
                  <dd className="font-medium tabular-nums">
                    {formatDuration(p.timeS)}{" "}
                    <span className="font-normal text-muted-foreground">({pace(p.meters / p.timeS)} /km)</span>
                  </dd>
                </div>
              ))}
            </dl>

            <dl className="grid grid-cols-[auto_auto_1fr] content-start gap-x-4 gap-y-1.5 text-sm">
              <dt className="col-span-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Training paces /km
              </dt>
              {data.paces &&
                PACE_ZONES.map((zone) => (
                  <div key={zone} className="contents">
                    <dt className="font-medium">
                      {zone} <span className="font-normal text-muted-foreground">{PACE_LABELS[zone].name}</span>
                    </dt>
                    <dd className="tabular-nums">
                      {pace(data.paces![zone].slowMps)}–{pace(data.paces![zone].fastMps)}
                    </dd>
                    <dd className="truncate text-muted-foreground">{PACE_LABELS[zone].use}</dd>
                  </div>
                ))}
            </dl>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
