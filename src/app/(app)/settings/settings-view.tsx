"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { CircleAlert, CircleCheck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { APP_NAME, APP_VERSION } from "@/components/brand";
import { PageHeader } from "@/components/page-header";
import { SYNC_QUERY_KEY } from "@/components/sync-status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, fetchJson } from "@/lib/api";
import type { SyncReport, SyncStatus } from "@/lib/sync/run";
import { AiCoachCard } from "./ai-card";
import { BackupCard } from "./backup-card";
import { Row } from "./row";

type HrZones = {
  sport?: string;
  trainingMethod?: string;
  restingHeartRateUsed?: number;
  maxHeartRateUsed?: number;
  lactateThresholdHeartRateUsed?: number;
  zone1Floor?: number;
  zone2Floor?: number;
  zone3Floor?: number;
  zone4Floor?: number;
  zone5Floor?: number;
};

type Status = {
  garmin:
    | { configured: false }
    | { configured: true; ok: true; tokenExpiresAt: string; scopes: string[]; hrZones: HrZones[] }
    | { configured: true; ok: false; status: number | null; error: string };
  sync: SyncStatus;
  syncIntervalMinutes: number;
  authEnabled: boolean;
  health: { kind: string; days: number; from: string; to: string }[];
  storage: { dataDir: string; dbBytes: number; fit: { files: number; bytes: number } };
};

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const HEALTH_LABELS: Record<string, string> = {
  summary: "Daily summaries",
  sleep: "Sleep",
  hrv: "HRV",
  weight: "Weigh-ins",
};

function reportLine(report: SyncReport) {
  const parts: string[] = [];
  if (report.activities) parts.push(`${report.activities.fetched} activities read, ${report.activities.created} new`);
  if (report.health) parts.push(`${Object.values(report.health).reduce((a, b) => a + b, 0)} health days`);
  if (report.fits) parts.push(`${report.fits.done} FIT files`);
  return parts.join(" · ") || "Nothing synced";
}

function KeyHelp() {
  return (
    <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
      <li>
        Open Garmin Connect on the web, go to the <b>Personal API Key</b> page in your account settings and create a new
        key (Garmin shows it only once).
      </li>
      <li>
        Put it in <code>.env</code> as <code>GARMIN_API_KEY=…</code> and restart the app (in Docker:{" "}
        <code>docker compose up -d</code>).
      </li>
      <li>Garmin emails you about a week before a key expires (30 days to 1 year, chosen when you create it).</li>
    </ol>
  );
}

export function SettingsView() {
  const { data, isLoading } = useQuery({ queryKey: ["status"], queryFn: () => fetchJson<Status>("/api/status") });

  // The AI and backup cards have their own queries, so they do not wait for the Garmin checks above them.
  return (
    <>
      <PageHeader title="Settings" description="Garmin connection, sync, AI coach, backup and local data" />
      <div className="grid gap-4 p-4 xl:grid-cols-2">
        {isLoading || !data ? <Skeleton className="h-96 w-full" /> : <StatusCards data={data} />}
        <AiCoachCard />
        <BackupCard />
      </div>
      <p className="px-4 pb-4 text-xs text-muted-foreground">
        {APP_NAME} v{APP_VERSION}
      </p>
    </>
  );
}

function StatusCards({ data }: { data: Status }) {
  const queryClient = useQueryClient();
  const sync = useMutation({
    mutationFn: (full: boolean) =>
      fetchJson<SyncStatus & { started: boolean }>("/api/sync", { method: "POST", body: JSON.stringify({ full }) }),
    onSuccess: (status) => {
      queryClient.setQueryData(SYNC_QUERY_KEY, status);
      toast("Sync started");
    },
    meta: { toast: false },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "busy") {
        toast.info("A sync is already running");
        void queryClient.invalidateQueries({ queryKey: SYNC_QUERY_KEY });
      } else toast.error(error.message);
    },
  });
  const { garmin, sync: status, health, storage } = data;
  const last = status.last;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Garmin Connect</CardTitle>
          <CardDescription>Personal API key from your Garmin Connect account (read-only access).</CardDescription>
        </CardHeader>
        <CardContent>
          {!garmin.configured ? (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertTitle>No API key configured</AlertTitle>
              <AlertDescription>
                <KeyHelp />
              </AlertDescription>
            </Alert>
          ) : !garmin.ok ? (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertTitle>
                {garmin.status === 401 || garmin.status === 403
                  ? "The API key is invalid, revoked or expired"
                  : "Garmin is not reachable"}
              </AlertTitle>
              <AlertDescription>
                <p className="font-mono text-xs">{garmin.error}</p>
                {(garmin.status === 401 || garmin.status === 403) && <KeyHelp />}
              </AlertDescription>
            </Alert>
          ) : (
            <dl>
              <Row label="Status">
                <span className="inline-flex items-center gap-1.5">
                  <CircleCheck className="size-4 text-status-success" aria-hidden /> Connected
                </span>
              </Row>
              <Row label="Access token">
                renews automatically; current one expires{" "}
                {formatDistanceToNow(new Date(garmin.tokenExpiresAt), { addSuffix: true })}
              </Row>
              <Row label="Permissions">
                <span className="text-xs text-muted-foreground">{garmin.scopes.join(", ")}</span>
              </Row>
            </dl>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Sync</CardTitle>
            <CardDescription>
              {data.syncIntervalMinutes > 0
                ? `Runs automatically every ${data.syncIntervalMinutes} minutes (SYNC_INTERVAL_MINUTES).`
                : "Automatic sync is off (SYNC_INTERVAL_MINUTES=0)."}
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={status.running || sync.isPending}
              onClick={() => sync.mutate(true)}
            >
              Full re-sync
            </Button>
            <Button size="sm" disabled={status.running || sync.isPending} onClick={() => sync.mutate(false)}>
              <RefreshCw className={status.running ? "animate-spin" : undefined} />
              Sync now
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <dl>
            <Row label="Last sync">
              {last?.finishedAt ? (
                <>
                  {formatDistanceToNow(last.finishedAt, { addSuffix: true })}
                  {last.full && " (full)"}
                  <div className={last.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                    {last.error ?? reportLine(last)}
                  </div>
                </>
              ) : (
                "Never"
              )}
            </Row>
            <Row label="Activities">
              {status.counts.activities}
              {status.latestActivity && (
                <span className="text-muted-foreground"> · latest {status.latestActivity.slice(0, 10)}</span>
              )}
            </Row>
            <Row label="FIT files">
              {status.counts.fit.done ?? 0} parsed
              {status.counts.fit.pending ? ` · ${status.counts.fit.pending} pending` : ""}
              {status.counts.fit.missing ? ` · ${status.counts.fit.missing} without a file` : ""}
              {status.counts.fit.error ? ` · ${status.counts.fit.error} failed (retried next sync)` : ""}
            </Row>
            {health.map((h) => (
              <Row key={h.kind} label={HEALTH_LABELS[h.kind] ?? h.kind}>
                {h.days} days{" "}
                <span className="text-muted-foreground">
                  · {h.from} → {h.to}
                </span>
              </Row>
            ))}
          </dl>
        </CardContent>
      </Card>

      {garmin.configured && garmin.ok && garmin.hrZones.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Heart rate zones</CardTitle>
            <CardDescription>As configured in Garmin Connect; change them there.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {garmin.hrZones.map((z, i) => {
              const floors = [z.zone1Floor, z.zone2Floor, z.zone3Floor, z.zone4Floor, z.zone5Floor];
              return (
                <dl key={i}>
                  <Row label="Applies to">
                    {(z.sport ?? "default").toLowerCase()} · {(z.trainingMethod ?? "").toLowerCase().replace(/_/g, " ")}
                  </Row>
                  <Row label="Resting / max">
                    {z.restingHeartRateUsed ?? "–"} / {z.maxHeartRateUsed ?? "–"} bpm
                    {z.lactateThresholdHeartRateUsed ? ` · LTHR ${z.lactateThresholdHeartRateUsed}` : ""}
                  </Row>
                  {floors.map((floor, k) => (
                    <Row key={k} label={`Zone ${k + 1}`}>
                      {floor ?? "–"}–{(floors[k + 1] ?? z.maxHeartRateUsed ?? 0) - (floors[k + 1] ? 1 : 0)} bpm
                    </Row>
                  ))}
                </dl>
              );
            })}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Local data</CardTitle>
          <CardDescription>
            Everything is cached on this server so pages are instant and Garmin is asked only for news.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl>
            <Row label="Data folder">
              <code className="text-xs">{storage.dataDir}</code>
            </Row>
            <Row label="Database">{mb(storage.dbBytes)}</Row>
            <Row label="FIT archive">
              {storage.fit.files} files · {mb(storage.fit.bytes)}
            </Row>
            <Row label="Access">
              {data.authEnabled ? (
                <form action="/api/logout" method="post" className="inline">
                  Password protected (DASHBOARD_PASSWORD) ·{" "}
                  <button type="submit" className="underline">
                    Sign out
                  </button>
                </form>
              ) : (
                <span className="text-muted-foreground">
                  Open to anyone who can reach this server (set DASHBOARD_PASSWORD to protect it)
                </span>
              )}
            </Row>
          </dl>
        </CardContent>
      </Card>
    </>
  );
}
