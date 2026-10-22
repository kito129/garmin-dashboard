import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Fields } from "@/lib/queries/activity-detail";
import type { Sport } from "@/lib/metrics/sport";
import type { Split } from "@/lib/metrics/splits";
import type { Zone } from "@/lib/metrics/zones";
import { formatDistance, formatDuration, formatNumber, formatSportSpeed } from "@/lib/metrics/units";

export type Stat = { label: string; value: string; sub?: string };

export function StatTiles({ stats }: { stats: Stat[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {stats.map((stat) => (
        <div key={stat.label} className="bg-card rounded-lg border p-3">
          <dt className="text-muted-foreground text-xs">{stat.label}</dt>
          <dd className="mt-1 text-xl font-semibold">{stat.value}</dd>
          {stat.sub && <dd className="text-muted-foreground mt-0.5 text-xs">{stat.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

// Zones are ordered categories of one measure, so a single hue; the bar length is the value and
// every value is printed, so nothing depends on color.
export function ZonesCard({ title, zones, unit, color }: { title: string; zones: Zone[]; unit: string; color: string }) {
  const total = zones.reduce((sum, z) => sum + z.seconds, 0) || 1;
  const max = Math.max(...zones.map((z) => z.seconds), 1);
  const top = zones.at(-1)?.zone;
  const range = (z: Zone) => {
    if (z.low === null && z.high === null) return "";
    if (z.low === null) return `< ${z.high} ${unit}`;
    // The top boundary is a device cap (e.g. 4000 W), not a real limit.
    if (z.zone === top) return `≥ ${z.low} ${unit}`;
    return `${z.low}–${z.high} ${unit}`;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2">
          {[...zones].reverse().map((z) => (
            <li key={z.zone} className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-3 text-sm">
              <div>
                <div className="font-medium">{z.zone === 0 ? "Below Z1" : `Zone ${z.zone}`}</div>
                <div className="text-muted-foreground text-xs">{range(z)}</div>
              </div>
              <div className="bg-muted h-3 rounded-sm">
                <div
                  className="h-3 rounded-r-sm"
                  style={{ width: `${(z.seconds / max) * 100}%`, background: color, minWidth: z.seconds > 0 ? 2 : 0 }}
                />
              </div>
              <div className="text-right tabular-nums">
                {formatDuration(z.seconds)}
                <span className="text-muted-foreground ml-1 text-xs">{Math.round((z.seconds / total) * 100)}%</span>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function SplitsTable({
  splits,
  sport,
  every,
  bare = false,
}: {
  splits: Split[];
  sport: Sport;
  every: number;
  // Just the table, for a card that brings its own header.
  bare?: boolean;
}) {
  const hasPower = splits.some((s) => s.avgPower !== null);
  const hasCadence = splits.some((s) => s.avgCadence !== null);
  const fastest = Math.max(...splits.filter((s) => !s.partial).map((s) => s.avgSpeedMps ?? 0));

  const table = (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>#</TableHead>
          <TableHead className="text-right">Distance</TableHead>
          <TableHead className="text-right">Time</TableHead>
          <TableHead className="text-right">{sport === "cycling" ? "Speed" : "Pace"}</TableHead>
          <TableHead className="text-right">Avg HR</TableHead>
          {hasPower && <TableHead className="text-right">Power</TableHead>}
          {hasCadence && <TableHead className="text-right">Cadence</TableHead>}
          <TableHead className="text-right">Elev. +/−</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="tabular-nums">
        {splits.map((s) => (
          <TableRow key={s.index}>
            <TableCell>{s.index}</TableCell>
            <TableCell className="text-right">{formatDistance(s.partial ? s.distanceM : every)}</TableCell>
            <TableCell className="text-right">{formatDuration(s.durationS)}</TableCell>
            <TableCell className={`text-right ${s.avgSpeedMps === fastest ? "font-semibold" : ""}`}>
              {formatSportSpeed(sport, s.avgSpeedMps)}
            </TableCell>
            <TableCell className="text-right">{formatNumber(s.avgHr, 0)}</TableCell>
            {hasPower && <TableCell className="text-right">{formatNumber(s.avgPower, 0, " W")}</TableCell>}
            {hasCadence && <TableCell className="text-right">{formatNumber(s.avgCadence, 0)}</TableCell>}
            <TableCell className="text-right">
              +{Math.round(s.elevGainM)} / −{Math.round(s.elevLossM)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
  if (bare) return <div className="overflow-x-auto">{table}</div>;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Splits ({formatDistance(every)})</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">{table}</CardContent>
    </Card>
  );
}

const num = (lap: Fields, key: string) => (typeof lap[key] === "number" ? (lap[key] as number) : null);

export function LapsTable({ laps, sport }: { laps: Fields[]; sport: Sport }) {
  const hasPower = laps.some((lap) => num(lap, "avgPower") !== null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Laps ({laps.length})</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Lap</TableHead>
              <TableHead className="text-right">Distance</TableHead>
              <TableHead className="text-right">Time</TableHead>
              <TableHead className="text-right">{sport === "cycling" ? "Speed" : "Pace"}</TableHead>
              <TableHead className="text-right">Avg HR</TableHead>
              <TableHead className="text-right">Max HR</TableHead>
              {hasPower && <TableHead className="text-right">Power</TableHead>}
              <TableHead className="text-right">Ascent</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {laps.map((lap, i) => (
              <TableRow key={i}>
                <TableCell>{i + 1}</TableCell>
                <TableCell className="text-right">{formatDistance(num(lap, "totalDistance"))}</TableCell>
                <TableCell className="text-right">{formatDuration(num(lap, "totalTimerTime"))}</TableCell>
                <TableCell className="text-right">
                  {formatSportSpeed(sport, num(lap, "enhancedAvgSpeed") ?? num(lap, "avgSpeed"))}
                </TableCell>
                <TableCell className="text-right">{formatNumber(num(lap, "avgHeartRate"), 0)}</TableCell>
                <TableCell className="text-right">{formatNumber(num(lap, "maxHeartRate"), 0)}</TableCell>
                {hasPower && <TableCell className="text-right">{formatNumber(num(lap, "avgPower"), 0, " W")}</TableCell>}
                <TableCell className="text-right">{formatNumber(num(lap, "totalAscent"), 0, " m")}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
