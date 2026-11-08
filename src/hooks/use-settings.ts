import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { aiKeys } from "@/hooks/use-ai";
import { fetchJson } from "@/lib/api";
import type { SyncStatus } from "@/lib/sync/run";

export const settingKeys = {
  all: ["settings"] as const,
  detail: (key: string) => ["settings", key] as const,
};

export type SettingValue = { key?: string; value: unknown };

export const settingQuery = (key: string) =>
  queryOptions({ queryKey: settingKeys.detail(key), queryFn: () => fetchJson<SettingValue>(`/api/settings/${key}`) });

// The error text is component-specific, so callers show it from `mutate(value, { onError })`.
export function useSaveSetting(key: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (value: unknown) =>
      fetchJson(`/api/settings/${key}`, { method: "PUT", body: JSON.stringify({ value }) }),
    onSuccess: (_, value) => {
      queryClient.setQueryData<SettingValue>(settingKeys.detail(key), { key, value });
      // The AI status reports the model and language settings.
      if (key.startsWith("ai.")) void queryClient.invalidateQueries({ queryKey: aiKeys.all });
    },
    meta: { toast: false },
  });
}

export function useClearSetting(key: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchJson(`/api/settings/${key}`, { method: "DELETE" }),
    onSuccess: () => queryClient.setQueryData<SettingValue>(settingKeys.detail(key), { key, value: null }),
    meta: { toast: false },
  });
}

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

export type Status = {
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

export const statusKeys = { all: ["status"] as const };

export const statusQuery = () =>
  queryOptions({ queryKey: statusKeys.all, queryFn: () => fetchJson<Status>("/api/status") });

export type Backup = { name: string; bytes: number; createdAt: number };
export type BackupList = { dir: string; backups: Backup[] };

export const backupKeys = { all: ["backups"] as const };

export const backupsQuery = () =>
  queryOptions({ queryKey: backupKeys.all, queryFn: () => fetchJson<BackupList>("/api/backup") });

export function useCreateBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchJson<Backup>("/api/backup", { method: "POST", body: "{}" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: backupKeys.all }),
  });
}
