"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { SportIcon } from "@/components/sport";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { activitiesQuery, searchQuery } from "@/hooks/use-activities";
import { MAX_COMPARE } from "@/lib/metrics/compare";
import { formatDate, formatDistance } from "@/lib/metrics/units";
import type { ActivityListItem, CompareItem } from "@/lib/contract/activities";

export function AddActivity({ items, onAdd }: { items: CompareItem[]; onAdd: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const { data = [] } = useQuery({ ...activitiesQuery(), enabled: open });
  const referenceId = items[0]?.id;
  // Not run without a reference, where similarTo would be left out and the search would list everything.
  const {
    data: nearby,
    error: nearbyError,
    isPlaceholderData: nearbyIsStale,
  } = useQuery({
    ...searchQuery({ similarTo: referenceId, limit: null }),
    enabled: open && referenceId !== undefined,
  });
  const taken = new Set(items.map((i) => i.id));
  const similar = (nearby?.rows ?? []).filter((a) => !taken.has(a.id));
  const similarIds = new Set(similar.map((a) => a.id));
  // Empty until the same-route rows for this reference have arrived, so rows do not jump from "All activities" up
  // to "Same route". A failed search still releases the list.
  const similarSettled = referenceId === undefined || (nearby !== undefined && !nearbyIsStale) || !!nearbyError;
  const rest = similarSettled ? data.filter((a) => !taken.has(a.id) && !similarIds.has(a.id)) : [];

  const item = (a: ActivityListItem) => (
    <CommandItem
      key={a.id}
      value={`${a.name} ${a.locationName ?? ""} ${a.startLocal} ${a.id}`}
      onSelect={() => {
        setOpen(false);
        onAdd(a.id);
      }}
    >
      <SportIcon sport={a.sport} />
      <span className="truncate">{a.name || "Untitled"}</span>
      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
        {formatDate(a.startLocal)} · {formatDistance(a.distanceM)}
      </span>
    </CommandItem>
  );

  return (
    <>
      {/* A disabled button gets no pointer events, so the hint sits on a wrapper. */}
      <span
        title={items.length >= MAX_COMPARE ? `Compare up to ${MAX_COMPARE} activities: remove one first` : undefined}
      >
        <Button size="sm" variant="outline" disabled={items.length >= MAX_COMPARE} onClick={() => setOpen(true)}>
          <Plus />
          Add activity
        </Button>
      </span>
      <CommandDialog open={open} onOpenChange={setOpen} title="Add an activity to the comparison">
        {/* CommandDialog only draws the dialog; the cmdk context comes from Command. */}
        <Command>
          <CommandInput placeholder="Search by name, place or date" />
          <CommandList>
            <CommandEmpty>No activities found.</CommandEmpty>
            {similar.length > 0 && <CommandGroup heading="Same route">{similar.map(item)}</CommandGroup>}
            <CommandGroup heading="All activities">{rest.map(item)}</CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
