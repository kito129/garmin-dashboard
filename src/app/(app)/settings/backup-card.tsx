"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { DatabaseBackup } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, fetchJson } from "@/lib/api";
import { Row } from "./row";

type Backup = { name: string; bytes: number; createdAt: number };
type BackupList = { dir: string; backups: Backup[] };

const BACKUPS_KEY = ["backups"];
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function BackupCard() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: BACKUPS_KEY, queryFn: () => fetchJson<BackupList>("/api/backup") });
  const backup = useMutation({
    mutationFn: () => fetchJson<Backup>("/api/backup", { method: "POST", body: "{}" }),
    onSuccess: (saved) => {
      toast.success("Backup saved", { description: `${saved.name} · ${mb(saved.bytes)}` });
      void queryClient.invalidateQueries({ queryKey: BACKUPS_KEY });
    },
    onError: (e) => toast.error(e.message, { description: e instanceof ApiError ? e.hint : undefined }),
  });
  const last = data?.backups[0];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>Backup</CardTitle>
          <CardDescription>
            A consistent copy of the database: activities, plans, notes, health, coach chats and dashboard layout. FIT files are
            not included; Garmin sends them again when needed.
          </CardDescription>
        </div>
        <Button size="sm" disabled={backup.isPending} onClick={() => backup.mutate()}>
          <DatabaseBackup className={backup.isPending ? "animate-pulse" : undefined} />
          {backup.isPending ? "Saving…" : "Back up now"}
        </Button>
      </CardHeader>
      <CardContent>
        {!data ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          <dl>
            <Row label="Last backup">
              {last ? (
                <>
                  {formatDistanceToNow(last.createdAt, { addSuffix: true })}
                  <div className="text-muted-foreground text-xs">
                    {last.name} · {mb(last.bytes)}
                  </div>
                </>
              ) : (
                <span className="text-muted-foreground">Never</span>
              )}
            </Row>
            <Row label="Copies kept">{data.backups.length}</Row>
            <Row label="Folder">
              <code className="text-xs">{data.dir}</code>
            </Row>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
