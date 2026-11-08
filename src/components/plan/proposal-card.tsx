"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useRefreshPlanning } from "@/hooks/use-planning";
import { fetchJson } from "@/lib/api";
import type { ApplyResult, ProposalView } from "@/lib/queries/proposals";
import { cn } from "@/lib/utils";

export const PROPOSALS_KEY = ["proposals"];

// A change the coach suggested, with Apply and Dismiss. Reads the proposal itself so it shows its
// current status wherever it appears (in the chat, on the plan page).
export function ProposalCard({
  id,
  initial,
  compact = false,
}: {
  id: number;
  initial?: ProposalView;
  compact?: boolean;
}) {
  const queryClient = useQueryClient();
  const refresh = useRefreshPlanning();
  const { data: p } = useQuery({
    queryKey: [...PROPOSALS_KEY, id],
    queryFn: () => fetchJson<ProposalView>(`/api/proposals/${id}`),
    initialData: initial,
  });
  const done = () => {
    void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
    refresh();
  };
  const apply = useMutation({
    mutationFn: () =>
      fetchJson<ApplyResult>(`/api/proposals/${id}`, { method: "PATCH", body: JSON.stringify({ status: "applied" }) }),
    onSuccess: (r) => {
      done();
      if (r.skipped.length)
        toast.warning(`Applied ${r.applied} change${r.applied === 1 ? "" : "s"}; skipped ${r.skipped.length}`, {
          description: r.skipped.map((s) => `${s.change}: ${s.reason}`).join("\n"),
        });
      else toast.success("The plan was updated");
    },
    onError: (e) => toast.error(e.message),
  });
  const dismiss = useMutation({
    mutationFn: () =>
      fetchJson(`/api/proposals/${id}`, { method: "PATCH", body: JSON.stringify({ status: "dismissed" }) }),
    onSuccess: done,
  });

  if (!p) return null;
  const pending = p.status === "pending";
  return (
    <div className={cn("flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm", !pending && "opacity-70")}>
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{p.summary}</p>
          <p className="text-xs text-muted-foreground">
            Suggested by the coach{p.origin === "review" ? " in the weekly review" : ""}
            {!compact && p.threadId ? (
              <>
                {" · "}
                <Link href={`/coach/${p.threadId}`} className="underline underline-offset-2">
                  conversation
                </Link>
              </>
            ) : null}
          </p>
        </div>
        {!pending && <Badge variant={p.status === "applied" ? "default" : "secondary"}>{p.status}</Badge>}
      </div>
      <ul className="list-disc space-y-0.5 pl-9 text-muted-foreground">
        {p.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {pending && (
        <div className="flex gap-2 pl-6">
          <Button size="sm" disabled={apply.isPending || dismiss.isPending} onClick={() => apply.mutate()}>
            <Check />
            Apply
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={apply.isPending || dismiss.isPending}
            onClick={() => dismiss.mutate()}
          >
            <X />
            Dismiss
          </Button>
        </div>
      )}
    </div>
  );
}

export function PendingProposals({ planId }: { planId: number }) {
  const { data } = useQuery({
    queryKey: [...PROPOSALS_KEY, "plan", planId],
    queryFn: () => fetchJson<ProposalView[]>(`/api/plans/${planId}/proposals`),
  });
  if (!data?.length) return null;
  return (
    <div className="flex flex-col gap-2">
      {data.map((p) => (
        <ProposalCard key={p.id} id={p.id} initial={p} />
      ))}
    </div>
  );
}
