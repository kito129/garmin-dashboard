"use client";

import { Check, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApplyProposal, useDismissProposal, usePlanProposals, useProposal } from "@/hooks/use-proposals";
import type { ApplyResult, ProposalView } from "@/lib/queries/proposals";
import { cn } from "@/lib/utils";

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
  const { data: p } = useProposal(id, initial);
  const apply = useApplyProposal(id);
  const dismiss = useDismissProposal(id);
  const onApplied = (r: ApplyResult) => {
    if (r.skipped.length)
      toast.warning(`Applied ${r.applied} change${r.applied === 1 ? "" : "s"}; skipped ${r.skipped.length}`, {
        description: r.skipped.map((s) => `${s.change}: ${s.reason}`).join("\n"),
      });
    else toast.success("The plan was updated");
  };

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
          <Button
            size="sm"
            disabled={apply.isPending || dismiss.isPending}
            onClick={() => apply.mutate(undefined, { onSuccess: onApplied })}
          >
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
  const { data } = usePlanProposals(planId);
  if (!data?.length) return null;
  return (
    <div className="flex flex-col gap-2">
      {data.map((p) => (
        <ProposalCard key={p.id} id={p.id} initial={p} />
      ))}
    </div>
  );
}
