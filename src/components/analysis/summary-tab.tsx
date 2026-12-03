"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type RunAnalysis, SHORT_RUN_M } from "@/lib/contract/analysis";
import { formatNumber } from "@/lib/metrics/units";
import { GoalCard } from "./goal-card";
import { StatsTable } from "./stats-table";

export function SummaryTab({ data }: { data: RunAnalysis }) {
  const { years, goal } = data.volume;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <GoalCard goal={goal} />
        <Card>
          <CardHeader>
            <CardTitle>Yearly totals</CardTitle>
            <CardDescription>
              Every run of each year, whatever the range or run type. Runs under {SHORT_RUN_M / 1000} km are left out
              while that filter is on.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {years.length === 0 ? (
              <p className="text-sm text-muted-foreground">No runs yet</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Year</TableHead>
                    <TableHead className="text-right">km</TableHead>
                    <TableHead className="text-right">Runs</TableHead>
                    <TableHead className="text-right">Avg km</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {years.map((y) => (
                    <TableRow key={y.year}>
                      <TableCell className="font-medium">{y.year}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(y.km, 0)}</TableCell>
                      <TableCell className="text-right tabular-nums">{y.count}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(y.avgKm, 1)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Statistics</CardTitle>
          <CardDescription>Totals, averages and standard deviation of the runs in the range.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.count === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No runs in this range</p>
          ) : (
            <StatsTable stats={data.stats} count={data.count} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
