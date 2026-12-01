"use client";

import { formatDistanceToNow } from "date-fns";
import { ClipboardCheck, Loader2 } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAiStatus } from "@/hooks/use-ai";
import { usePlanReview, useStartReview } from "@/hooks/use-plans";
import { ProposalCard } from "./proposal-card";

// The coach's look back at a week: how it went, recovery, and changes it suggests for next week.
export function WeekReview({ planId, weekStart }: { planId: number; weekStart: string }) {
  const { data: ai } = useAiStatus();
  const { data } = usePlanReview(planId, weekStart);
  const start = useStartReview(planId, weekStart);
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
      {data && (data.insight || data.proposals.length > 0) && (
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
