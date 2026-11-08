"use client";

import { useMutation } from "@tanstack/react-query";
import { CalendarRange } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useRefreshPlanning } from "@/hooks/use-planning";
import { fetchJson } from "@/lib/api";
import { daysBetween, todayLocal } from "@/lib/dates";
import { formatDate } from "@/lib/metrics/units";
import type { Goal, Plan } from "@/lib/contract/plans";

// Races within this many days (about 14 months) are in a season by default.
const SEASON_DAYS = 430;

// Turns the plan into a season: every race ahead sets the phases and the next one is always the one the
// weeks work toward. What has happened stays; the weeks to come are rebuilt from templates.
export function SeasonDialog({ plan, goals }: { plan: Plan; goals: Goal[] }) {
  const refresh = useRefreshPlanning();
  const [open, setOpen] = useState(false);
  const ahead = goals.filter((g) => g.eventDate >= todayLocal() && g.priority !== "C");
  const [picked, setPicked] = useState<number[] | null>(null);
  // By default the races of the next 14 months; a goal that was deleted meanwhile drops out.
  const chosen = (
    picked ?? ahead.filter((g) => daysBetween(todayLocal(), g.eventDate) <= SEASON_DAYS).map((g) => g.id)
  ).filter((id) => ahead.some((g) => g.id === id));
  const save = useMutation({
    mutationFn: () =>
      fetchJson(`/api/plans/${plan.id}/season`, { method: "POST", body: JSON.stringify({ goalIds: chosen }) }),
    onSuccess: () => {
      refresh();
      setOpen(false);
      toast.success("The plan is now a season");
    },
    onError: (e) => toast.error(e.message),
  });
  if (!ahead.length) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <CalendarRange />
          Plan the season
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Plan the season</DialogTitle>
          <DialogDescription>
            Each race sets its own build and taper, with a recovery after it, and the next race is always the one the
            weeks work toward. Weeks up to the current one stay as they are; the following ones are rebuilt from
            templates, keeping what you wrote or edited.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2 text-sm">
          {ahead.map((g) => (
            <li key={g.id}>
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={chosen.includes(g.id)}
                  onCheckedChange={(on) =>
                    setPicked(on === true ? [...chosen, g.id] : chosen.filter((id) => id !== g.id))
                  }
                />
                <span className="font-medium">{g.name}</span>
                <span className="text-muted-foreground">
                  {formatDate(g.eventDate)} · {g.priority}
                  {g.dateStatus === "tentative" ? " · date to be decided" : ""}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button disabled={!chosen.length || save.isPending} onClick={() => save.mutate()}>
            Build the season
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
