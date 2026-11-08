import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { fetchJson } from "@/lib/api";
import type { Thread } from "@/lib/queries/coach";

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
