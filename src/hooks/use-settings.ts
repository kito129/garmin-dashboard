import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { aiKeys } from "@/hooks/use-ai";
import { fetchJson } from "@/lib/api";
import type { StatusBody } from "@/lib/contract/status";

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
      fetchJson<SettingValue>(`/api/settings/${key}`, { method: "PUT", body: JSON.stringify({ value }) }),
    // Cache what the server stored (parsed and trimmed), not what was sent.
    onSuccess: (saved) => {
      queryClient.setQueryData<SettingValue>(settingKeys.detail(key), saved);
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

export const statusKeys = { all: ["status"] as const };

export const statusQuery = () =>
  queryOptions({ queryKey: statusKeys.all, queryFn: () => fetchJson<StatusBody>("/api/status") });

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
