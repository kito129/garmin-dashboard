import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { fetchJson, retryUnless404 } from "@/lib/api";
import type { Thread, ThreadSummary, ThreadView } from "@/lib/contract/coach";

export const coachKeys = {
  list: ["coach-threads"] as const,
  detail: (id: string) => ["coach-thread", id] as const,
};

export const threadsQuery = () =>
  queryOptions({
    queryKey: coachKeys.list,
    queryFn: () => fetchJson<ThreadSummary[]>("/api/coach"),
  });

// useChat reads its messages only when it mounts, so every visit fetches the thread: nothing is kept in the
// cache, and a cached copy without the last reply never reaches the chat. Later refetches would be ignored by
// the mounted chat, so the page does not refetch on focus or reconnect.
export const threadQuery = (id: string) =>
  queryOptions({
    queryKey: coachKeys.detail(id),
    queryFn: () => fetchJson<ThreadView>(`/api/coach/${id}`),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: retryUnless404,
  });

export function useThreads() {
  return useQuery(threadsQuery());
}

// Creates a conversation (optionally about an activity) and opens it; a question passed along is
// sent as soon as the page loads. A POST, never a link: link prefetching would create threads.
export function useStartConversation() {
  const router = useRouter();
  return useMutation({
    mutationFn: ({ activityId }: { activityId?: number; question?: string }) =>
      fetchJson<Thread>("/api/coach", {
        method: "POST",
        body: JSON.stringify(activityId ? { context: { activityId } } : {}),
      }),
    onSuccess: (thread, { question }) =>
      router.push(`/coach/${thread.id}${question ? `?q=${encodeURIComponent(question)}` : ""}`),
    onError: (e) => toast.error(`Could not start a conversation: ${e.message}`),
    meta: { toast: false },
  });
}

export function useDeleteThread() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fetchJson(`/api/coach/${id}`, { method: "DELETE" }),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: coachKeys.detail(id), type: "inactive" });
      void queryClient.invalidateQueries({ queryKey: coachKeys.list });
    },
  });
}
