"use client";

import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useRefreshPlanning } from "@/hooks/use-planning";
import { fetchJson } from "@/lib/api";
import { SPORT_LABELS } from "@/lib/metrics/sport";
import { formatDuration } from "@/lib/metrics/units";
import type { Goal } from "@/lib/queries/plans";
import { GOAL_SPORTS, goalInput } from "@/lib/training/plan-schemas";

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
  const refresh = useRefreshPlanning();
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
  }));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const payload = {
    name: form.name,
    sport: form.sport,
    eventDate: form.eventDate,
    distanceM: form.distanceKm ? Number(form.distanceKm) * 1000 : null,
    elevGainM: form.elevGainM ? Number(form.elevGainM) : null,
    targetTimeS: parseDuration(form.targetTime),
    priority: form.priority,
    notes: form.notes || null,
  };
  const parsed = goalInput.safeParse(payload);

  const save = useMutation({
    mutationFn: () =>
      fetchJson(goal ? `/api/goals/${goal.id}` : "/api/goals", { method: goal ? "PATCH" : "POST", body: JSON.stringify(payload) }),
    onSuccess: () => {
      refresh();
      setOpen(false);
      toast.success(goal ? "Goal saved" : "Goal added");
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => fetchJson(`/api/goals/${goal!.id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setOpen(false);
    },
  });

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
            <Input id="goal-name" value={form.name} maxLength={80} placeholder="e.g. Sgamelaa 2027" onChange={(e) => set({ name: e.target.value })} />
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
            <Input id="goal-date" type="date" value={form.eventDate} onChange={(e) => set({ eventDate: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="goal-distance">Distance (km)</Label>
            <Input id="goal-distance" type="number" inputMode="decimal" min={0} step="0.1" value={form.distanceKm} onChange={(e) => set({ distanceKm: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="goal-elevation">Elevation gain (m)</Label>
            <Input id="goal-elevation" type="number" inputMode="numeric" min={0} value={form.elevGainM} onChange={(e) => set({ elevGainM: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="goal-time">Target time (h:mm:ss)</Label>
            <Input id="goal-time" placeholder="optional" value={form.targetTime} onChange={(e) => set({ targetTime: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label>Priority</Label>
            <ToggleGroup type="single" variant="outline" size="sm" value={form.priority} onValueChange={(p) => p && set({ priority: p as "A" | "B" | "C" })}>
              <ToggleGroupItem value="A">A · main</ToggleGroupItem>
              <ToggleGroupItem value="B">B</ToggleGroupItem>
              <ToggleGroupItem value="C">C</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="goal-notes">Notes</Label>
            <Textarea id="goal-notes" rows={2} maxLength={2000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
          </div>
        </div>
        <DialogFooter>
          {goal && (
            <Button variant="ghost" className="text-destructive mr-auto" disabled={remove.isPending} onClick={() => remove.mutate()}>
              Delete
            </Button>
          )}
          <Button disabled={!parsed.success || save.isPending} onClick={() => save.mutate()}>
            {goal ? "Save" : "Add goal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
