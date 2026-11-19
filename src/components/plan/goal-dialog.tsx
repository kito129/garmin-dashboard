"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Switch } from "@/components/ui/switch";
import { referencesQuery } from "@/hooks/use-activities";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDeleteGoal, useSaveGoal } from "@/hooks/use-goals";
import { errorToast } from "@/lib/api";
import { DATE_RE } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { SPORT_LABELS } from "@/lib/metrics/sport";
import { formatDate, formatDuration } from "@/lib/metrics/units";
import { type Goal, type GoalInput, GOAL_SPORTS, goalInput } from "@/lib/contract/plans";

const sportLabel = (s: string) => (s === "multisport" ? "Multisport" : SPORT_LABELS[s as keyof typeof SPORT_LABELS]);

// "1:45:00", "45:00" or "105" (minutes) to seconds.
export function parseDuration(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const parts = t.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 1) return parts[0] * 60;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function GoalDialog({ goal, trigger }: { goal?: Goal; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => ({
    name: goal?.name ?? "",
    sport: goal?.sport ?? "running",
    eventDate: goal?.eventDate ?? "",
    distanceKm: goal?.distanceM ? String(goal.distanceM / 1000) : "",
    elevGainM: goal?.elevGainM ? String(goal.elevGainM) : "",
    targetTime: goal?.targetTimeS ? formatDuration(goal.targetTimeS) : "",
    priority: goal?.priority ?? "A",
    notes: goal?.notes ?? "",
    tentative: goal?.dateStatus === "tentative",
    referenceActivityId: goal?.referenceActivityId ? String(goal.referenceActivityId) : "",
  }));
  // Efforts of the same sport before the event, near its distance when it has one, and always the one
  // already chosen; the server filters them. Typing a distance waits for a pause.
  const distanceKm = useDebouncedValue(Number(form.distanceKm) || undefined, 250);
  const {
    data: referenceChoices = [],
    error: referencesError,
    isPlaceholderData,
  } = useQuery({
    ...referencesQuery({
      sport: form.sport as GoalInput["sport"],
      distanceKm,
      before: DATE_RE.test(form.eventDate) ? form.eventDate : undefined,
      includeId: goal?.referenceActivityId ?? undefined,
    }),
    enabled: open,
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  // The form keeps sport as a plain string; goalInput.safeParse below is what guards the Save button.
  const payload: GoalInput = {
    name: form.name,
    sport: form.sport as GoalInput["sport"],
    eventDate: form.eventDate,
    distanceM: form.distanceKm ? Number(form.distanceKm) * 1000 : null,
    elevGainM: form.elevGainM ? Number(form.elevGainM) : null,
    targetTimeS: parseDuration(form.targetTime),
    priority: form.priority,
    notes: form.notes || null,
    dateStatus: form.tentative ? "tentative" : "confirmed",
    referenceActivityId: form.referenceActivityId ? Number(form.referenceActivityId) : null,
  };
  const parsed = goalInput.safeParse(payload);

  const save = useSaveGoal(goal?.id);
  const remove = useDeleteGoal(goal?.id);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{goal ? "Edit goal" : "Add a goal"}</DialogTitle>
          <DialogDescription>An event you train for. Plans can be built toward it.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="goal-name">Name</Label>
            <Input
              id="goal-name"
              value={form.name}
              maxLength={80}
              placeholder="e.g. Sgamelaa 2027"
              onChange={(e) => set({ name: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Sport</Label>
            <Select value={form.sport} onValueChange={(sport) => set({ sport })}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GOAL_SPORTS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {sportLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="goal-date">Date</Label>
            <Input
              id="goal-date"
              type="date"
              value={form.eventDate}
              onChange={(e) => set({ eventDate: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="goal-distance">Distance (km)</Label>
            <Input
              id="goal-distance"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.1"
              value={form.distanceKm}
              onChange={(e) => set({ distanceKm: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="goal-elevation">Elevation gain (m)</Label>
            <Input
              id="goal-elevation"
              type="number"
              inputMode="numeric"
              min={0}
              value={form.elevGainM}
              onChange={(e) => set({ elevGainM: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="goal-time">Target time (h:mm:ss)</Label>
            <Input
              id="goal-time"
              placeholder="optional"
              value={form.targetTime}
              onChange={(e) => set({ targetTime: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Priority</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={form.priority}
              onValueChange={(p) => p && set({ priority: p as "A" | "B" | "C" })}
            >
              <ToggleGroupItem value="A">A · main</ToggleGroupItem>
              <ToggleGroupItem value="B">B</ToggleGroupItem>
              <ToggleGroupItem value="C">C</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch size="sm" checked={form.tentative} onCheckedChange={(tentative) => set({ tentative })} />
            Race still to be chosen: the date only places the phases of the season
          </label>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Measured against</Label>
            <Select
              value={form.referenceActivityId || "auto"}
              onValueChange={(v) => set({ referenceActivityId: v === "auto" ? "" : v })}
            >
              <SelectTrigger className={cn("w-full", isPlaceholderData && "opacity-60")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automatic: the earlier edition, else your best similar race</SelectItem>
                {referenceChoices.map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {formatDate(a.startLocal)} · {a.name ?? a.typeKey} · {formatDuration(a.durationS)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {referencesError && referenceChoices.length === 0 && (
              <p className="text-xs text-destructive">
                Could not load your races: {errorToast(referencesError).message}
              </p>
            )}
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="goal-notes">Notes</Label>
            <Textarea
              id="goal-notes"
              rows={2}
              maxLength={2000}
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </div>
        </div>
        <DialogFooter>
          {goal && (
            <Button
              variant="ghost"
              className="mr-auto text-destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate(undefined, { onSuccess: () => setOpen(false) })}
            >
              Delete
            </Button>
          )}
          <Button
            disabled={!parsed.success || save.isPending}
            onClick={() =>
              save.mutate(payload, {
                onSuccess: () => {
                  setOpen(false);
                  toast.success(goal ? "Goal saved" : "Goal added");
                },
              })
            }
          >
            {goal ? "Save" : "Add goal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
