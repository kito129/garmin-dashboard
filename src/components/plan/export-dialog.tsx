"use client";

import { CalendarDays, Download, Watch } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

// FIT workouts go onto the watch over USB: Garmin's API cannot write, and on macOS the watch is an
// MTP device that Finder does not show.
export function ExportDialog({
  planId,
  weekStart,
  weekLabel,
}: {
  planId: number;
  weekStart: string;
  weekLabel: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Download /> Export
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Export</DialogTitle>
          <DialogDescription>Workouts for the watch, or the whole plan for your calendar.</DialogDescription>
        </DialogHeader>
        <section className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <Watch className="size-4" /> To the watch
          </h3>
          <Button variant="outline" className="self-start" asChild>
            <a href={`/api/plans/${planId}/week/fit?start=${weekStart}`} download>
              <Download /> FIT files for {weekLabel} (.zip)
            </a>
          </Button>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Unzip the download. Padel is left out: there is nothing for the watch to guide.</li>
            <li>
              Connect the watch with its USB cable and open <b>OpenMTP</b> (openmtp.org); Finder does not show Garmin
              watches.
            </li>
            <li>
              Copy the <code>.fit</code> files into <code>GARMIN/NewFiles</code>.
            </li>
            <li>Unplug the watch. The workouts appear under Training › Workouts.</li>
          </ol>
          <p className="text-xs text-muted-foreground">A single workout can be downloaded from its dialog too.</p>
        </section>
        <section className="flex flex-col gap-2 border-t pt-3">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <CalendarDays className="size-4" /> To your calendar
          </h3>
          <Button variant="outline" className="self-start" asChild>
            <a href={`/api/plans/${planId}/ics`} download>
              <Download /> Whole plan (.ics)
            </a>
          </Button>
          <p className="text-sm text-muted-foreground">
            A one-off import into a calendar of its own: after the plan changes, delete that calendar and import again.
          </p>
        </section>
      </DialogContent>
    </Dialog>
  );
}
