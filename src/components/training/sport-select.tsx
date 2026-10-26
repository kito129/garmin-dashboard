"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SPORT_LABELS, SPORTS, type Sport, type SportFilter } from "@/lib/metrics/sport";

// A dropdown to look at one sport or all of them. `sports` are the ones to offer (those the
// athlete has done); a sport that is selected but no longer in the list stays, so the trigger
// never shows a value it cannot name.
export function SportSelect({
  value,
  onChange,
  sports,
  label = "Sport",
}: {
  value: SportFilter;
  onChange: (sport: SportFilter) => void;
  sports: Sport[];
  label?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as SportFilter)}>
      <SelectTrigger className="w-44" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All sports</SelectItem>
        {SPORTS.filter((sport) => sport === value || sports.includes(sport)).map((sport) => (
          <SelectItem key={sport} value={sport}>
            {SPORT_LABELS[sport]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
