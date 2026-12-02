import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RUN_FIELD_META, type RunFieldKey, type StatRow } from "@/lib/contract/analysis";
import { formatDuration, formatNumber } from "@/lib/metrics/units";
import { formatField } from "./format-field";

const DASH = "–";

// The standard deviation of a pace is a duration, so it has no "/km". Rest days are plain days.
function cell(field: RunFieldKey, v: number | null, spread = false): string {
  if (v === null) return DASH;
  if (field === "restDays") return formatNumber(v, 1);
  if (spread && RUN_FIELD_META[field].kind === "pace") return formatDuration(v);
  return formatField(RUN_FIELD_META[field].kind, v);
}

export function StatsTable({ stats, count }: { stats: StatRow[]; count: number }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Field</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="text-right">Average</TableHead>
          <TableHead className="text-right">Std dev</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell className="font-medium">Runs</TableCell>
          <TableCell className="text-right tabular-nums">{count}</TableCell>
          <TableCell className="text-right">{DASH}</TableCell>
          <TableCell className="text-right">{DASH}</TableCell>
        </TableRow>
        {stats.map((row) => (
          <TableRow key={row.field}>
            <TableCell className="font-medium">{RUN_FIELD_META[row.field].label}</TableCell>
            <TableCell className="text-right tabular-nums">{cell(row.field, row.sum)}</TableCell>
            <TableCell className="text-right tabular-nums">{cell(row.field, row.mean)}</TableCell>
            <TableCell className="text-right tabular-nums">{cell(row.field, row.stdev, true)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
