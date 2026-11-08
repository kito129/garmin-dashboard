"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ClipboardCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AI_STATUS_KEY, useAiStatus } from "@/hooks/use-data";
import type { ReviewState } from "@/lib/ai/review";
import { ApiError, fetchJson } from "@/lib/api";
import { ProposalCard } from "./proposal-card";

// The coach's look back at a week: how it went, recovery, and changes it suggests for next week.
export function WeekReview({ planId, weekStart }: { planId: number; weekStart: string }) {
  const queryClient = useQueryClient();
  const { data: ai } = useAiStatus();
  const key = ["plan-review", planId, weekStart];
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => fetchJson<ReviewState>(`/api/plans/${planId}/review?week=${weekStart}`),
    refetchInterval: (query) => (query.state.data?.running ? 3_000 : false),
  });
  const start = useMutation({
    mutationFn: () => fetchJson(`/api/plans/${planId}/review`, { method: "POST", body: JSON.stringify({ weekStart }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: AI_STATUS_KEY });
    },
    onError: (e) => toast.error(e.message, { description: e instanceof ApiError ? e.hint : undefined }),
  });
  const running = data?.running || start.isPending;
  const disabled = !ai?.features.feedback || (Boolean(ai?.busy) && !running);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <ClipboardCheck className="size-4 text-brand" aria-hidden />
            Weekly review
          </CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-2">
            {data?.insight ? (
              <>
                {data.insight.model} · {formatDistanceToNow(data.insight.createdAt, { addSuffix: true })}
                {data.stale && <Badge variant="outline">outdated</Badge>}
              </>
            ) : (
              "The coach compares the week with the plan, looks at your recovery and may suggest changes to next week."
            )}
          </CardDescription>
        </div>
        <Button
          size="sm"
          variant={data?.insight ? "outline" : "default"}
          disabled={disabled || running}
          title={ai?.busy ? `The coach is busy: ${ai.busy.label}` : undefined}
          onClick={() => start.mutate()}
        >
          {running ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}
          {running ? "Reviewing…" : data?.insight ? "Review again" : "Review this week"}
        </Button>
      </CardHeader>
      {(data?.insight || data?.proposals.length) && (
        <CardContent className="flex flex-col gap-3">
          {data.insight && <Markdown>{data.insight.content}</Markdown>}
          {data.proposals.map((p) => (
            <ProposalCard key={p.id} id={p.id} initial={p} />
          ))}
        </CardContent>
      )}
    </Card>
  );
}
