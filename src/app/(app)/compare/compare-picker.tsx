"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { SportIcon } from "@/components/sport";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { fetchJson } from "@/lib/api";
import { findSimilar, MAX_COMPARE } from "@/lib/metrics/compare";
import { formatDate, formatDistance } from "@/lib/metrics/units";
import type { ActivityListItem } from "@/lib/queries/activities";
import type { CompareItem } from "@/lib/contract/activities";

export function AddActivity({ items, onAdd }: { items: CompareItem[]; onAdd: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const { data = [] } = useQuery({
    queryKey: ["activities"],
    queryFn: () => fetchJson<ActivityListItem[]>("/api/activities"),
    enabled: open,
  });
  const reference = data.find((a) => a.id === items[0]?.id);
  const taken = new Set(items.map((i) => i.id));
  const similar = reference ? findSimilar(reference, data).filter((a) => !taken.has(a.id)) : [];
  const similarIds = new Set(similar.map((a) => a.id));
  const rest = data.filter((a) => !taken.has(a.id) && !similarIds.has(a.id));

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
      <Button size="sm" variant="outline" disabled={items.length >= MAX_COMPARE} onClick={() => setOpen(true)}>
        <Plus />
        Add activity
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Add an activity to the comparison">
        <CommandInput placeholder="Search by name, place or date" />
        <CommandList>
          <CommandEmpty>No activities found.</CommandEmpty>
          {similar.length > 0 && <CommandGroup heading="Same route">{similar.map(item)}</CommandGroup>}
          <CommandGroup heading="All activities">{rest.map(item)}</CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
