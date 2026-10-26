"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RANGES, type RangeKey } from "@/lib/metrics/range";

// A dropdown of the shared date ranges (last 3 / 6 / 12 months, all time).
export function RangeSelect({
  value,
  onChange,
  label = "Date range",
}: {
  value: RangeKey;
  onChange: (range: RangeKey) => void;
  label?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as RangeKey)}>
      <SelectTrigger className="w-40" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(RANGES).map(([key, text]) => (
          <SelectItem key={key} value={key}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
