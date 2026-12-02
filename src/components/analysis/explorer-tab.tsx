"use client";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { RUN_FIELD_KEYS, RUN_FIELD_META, type AnalysisParams, type RunFieldKey } from "@/lib/contract/analysis";
import { ScatterCard } from "./scatter-card";

type Choice = { x: RunFieldKey; y: RunFieldKey; y2: RunFieldKey | null };
const DEFAULT: Choice = { x: "distanceM", y: "avgHr", y2: null };
const NONE = "none";

const isField = (v: unknown): v is RunFieldKey => RUN_FIELD_KEYS.includes(v as RunFieldKey);

function FieldSelect({
  label,
  value,
  onChange,
  none,
}: {
  label: string;
  value: RunFieldKey | null;
  onChange: (value: RunFieldKey | null) => void;
  none?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      <Select value={value ?? NONE} onValueChange={(v) => onChange(isField(v) ? v : null)}>
        <SelectTrigger className="w-48" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {none && <SelectItem value={NONE}>None</SelectItem>}
          {RUN_FIELD_KEYS.map((key) => (
            <SelectItem key={key} value={key}>
              {RUN_FIELD_META[key].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// Any field of the run table against any other, with an optional second y field.
export function ExplorerTab({ params }: { params: AnalysisParams }) {
  const [stored, setStored] = useLocalStorage<Choice>("analysis.explorer", DEFAULT);
  const saved: Partial<Record<keyof Choice, unknown>> = stored && typeof stored === "object" ? stored : {};
  const x = isField(saved.x) ? saved.x : DEFAULT.x;
  const y = isField(saved.y) ? saved.y : DEFAULT.y;
  const y2 = isField(saved.y2) && saved.y2 !== y ? saved.y2 : null;
  const ys = y2 ? [y, y2] : [y];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <FieldSelect label="X axis" value={x} onChange={(v) => v && setStored({ x: v, y, y2 })} />
        <FieldSelect label="Y axis" value={y} onChange={(v) => v && setStored({ x, y: v, y2 })} />
        <FieldSelect label="Second Y axis" value={y2} none onChange={(v) => setStored({ x, y, y2: v })} />
      </div>
      <ScatterCard
        x={x}
        ys={ys}
        params={params}
        height={420}
        title={`${ys.map((k) => RUN_FIELD_META[k].label).join(" and ")} by ${RUN_FIELD_META[x].label.toLowerCase()}`}
      />
    </div>
  );
}
