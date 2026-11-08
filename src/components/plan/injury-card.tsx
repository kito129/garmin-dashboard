"use client";

import { useMutation } from "@tanstack/react-query";
import { HeartPulse, Pencil, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useInjuries, useRefreshPlanning } from "@/hooks/use-planning";
import { fetchJson } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import { formatDate, formatDistance } from "@/lib/metrics/units";
import type { Injury } from "@/lib/contract/injuries";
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

function InjuryDialog({ injury, trigger }: { injury?: Injury; trigger: ReactNode }) {
  const refresh = useRefreshPlanning();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => ({
    area: injury?.area ?? "knee",
    side: injury?.side ?? "left",
    kind: injury?.kind ?? "",
    startDate: injury?.startDate ?? todayLocal(),
    status: injury?.status ?? "active",
    notes: injury?.notes ?? "",
  }));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const save = useMutation({
    mutationFn: () =>
      fetchJson(injury ? `/api/injuries/${injury.id}` : "/api/injuries", {
        method: injury ? "PATCH" : "POST",
        body: JSON.stringify({ ...form, notes: form.notes || null }),
      }),
    onSuccess: () => {
      refresh();
      setOpen(false);
      toast.success(injury ? "Injury saved" : "Injury added");
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => fetchJson(`/api/injuries/${injury!.id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setOpen(false);
    },
    onError: (e) => toast.error(e.message),
  });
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
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="inj-area">Area</Label>
            <Input id="inj-area" value={form.area} maxLength={40} onChange={(e) => set({ area: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label>Side</Label>
            <Select value={form.side} onValueChange={(side) => set({ side: side as typeof form.side })}>
              <SelectTrigger className="w-full">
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
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="inj-kind">What is it</Label>
            <Input
              id="inj-kind"
              value={form.kind}
              maxLength={80}
              placeholder="e.g. iliotibial band syndrome"
              onChange={(e) => set({ kind: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="inj-start">Since</Label>
            <Input
              id="inj-start"
              type="date"
              value={form.startDate}
              onChange={(e) => set({ startDate: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Status</Label>
            <Select value={form.status} onValueChange={(status) => set({ status: status as typeof form.status })}>
              <SelectTrigger className="w-full">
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
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="inj-notes">Notes</Label>
            <Textarea
              id="inj-notes"
              rows={2}
              maxLength={2000}
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </div>
        </div>
        <DialogFooter>
          {injury && (
            <Button
              variant="ghost"
              className="mr-auto text-destructive"
              disabled={remove.isPending}
              onClick={() => window.confirm("Delete this injury and its pain log?") && remove.mutate()}
            >
              Delete
            </Button>
          )}
          <Button
            disabled={!form.area.trim() || !form.kind.trim() || !form.startDate || save.isPending}
            onClick={() => save.mutate()}
          >
            {injury ? "Save" : "Add injury"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const SCALE = Array.from({ length: 11 }, (_, i) => String(i));

function PainDialog({ injury, trigger }: { injury: Injury; trigger: ReactNode }) {
  const refresh = useRefreshPlanning();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ date: todayLocal(), during: "", nextMorning: "", note: "" });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const save = useMutation({
    mutationFn: () =>
      fetchJson(`/api/injuries/${injury.id}/pain`, {
        method: "POST",
        body: JSON.stringify({
          date: form.date,
          during: form.during === "" ? null : Number(form.during),
          nextMorning: form.nextMorning === "" ? null : Number(form.nextMorning),
          note: form.note || null,
        }),
      }),
    onSuccess: () => {
      refresh();
      setOpen(false);
      toast.success("Pain logged");
    },
    onError: (e) => toast.error(e.message),
  });
  const scale = (value: string, onChange: (v: string) => void) => (
    <Select value={value || "none"} onValueChange={(v) => onChange(v === "none" ? "" : v)}>
      <SelectTrigger className="w-full">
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
  );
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
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="pain-date">Day</Label>
            <Input id="pain-date" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label>During the activity</Label>
            {scale(form.during, (during) => set({ during }))}
          </div>
          <div className="grid gap-1.5">
            <Label>The morning after</Label>
            {scale(form.nextMorning, (nextMorning) => set({ nextMorning }))}
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="pain-note">Note</Label>
            <Input
              id="pain-note"
              value={form.note}
              maxLength={500}
              placeholder="optional"
              onChange={(e) => set({ note: e.target.value })}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            disabled={(form.during === "" && form.nextMorning === "") || !form.date || save.isPending}
            onClick={() => save.mutate()}
          >
            Log pain
          </Button>
        </DialogFooter>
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
