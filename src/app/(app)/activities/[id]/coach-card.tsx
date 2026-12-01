"use client";

import { useCompletion } from "@ai-sdk/react";
import { useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { CircleAlert, RefreshCw, Sparkles, Square } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { activityKeys } from "@/hooks/use-activities";
import { useAiStatus } from "@/hooks/use-ai";
import { useWaitingLabel } from "@/hooks/use-waiting-label";
import { type AiProblem, parseAiError } from "@/lib/ai/client-errors";
import type { InsightState } from "@/lib/contract/ai";

export function CoachCard({ activityId, initial }: { activityId: number; initial: InsightState }) {
  const queryClient = useQueryClient();
  const { data: ai } = useAiStatus();
  const [problem, setProblem] = useState<AiProblem | null>(null);
  const { completion, complete, isLoading, stop } = useCompletion({
    api: `/api/activities/${activityId}/insight`,
    onFinish: () => void queryClient.invalidateQueries({ queryKey: activityKeys.detail(activityId) }),
    onError: (e) => setProblem(parseAiError(e)),
  });
  const waitingLabel = useWaitingLabel(isLoading && !completion);

  // While streaming show the new text; afterwards the saved one comes back from the server.
  const text = completion || initial.insight?.content || "";
  const saved = initial.insight;
  const unavailable =
    ai && !ai.features.feedback
      ? (ai.error?.message ?? "The AI coach is not available")
      : ai?.busy
        ? `The coach is busy: ${ai.busy.label}`
        : null;

  const generate = () => {
    setProblem(null);
    void complete("");
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-brand" aria-hidden />
            Coach&apos;s take
          </CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-x-2">
            {isLoading ? (
              completion ? (
                "Writing…"
              ) : (
                waitingLabel
              )
            ) : saved ? (
              <>
                <span>
                  {saved.model} · {formatDistanceToNow(saved.createdAt, { addSuffix: true })}
                </span>
                {initial.stale && !completion && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge variant="outline">outdated</Badge>
                    </TooltipTrigger>
                    <TooltipContent>The data about this activity changed since it was written.</TooltipContent>
                  </Tooltip>
                )}
              </>
            ) : (
              "Feedback on this session from your AI coach, based on its splits, zones, your note, recovery and recent training."
            )}
          </CardDescription>
        </div>
        {isLoading ? (
          <Button size="sm" variant="outline" onClick={stop}>
            <Square />
            Stop
          </Button>
        ) : (
          <Button
            size="sm"
            variant={text ? "outline" : "default"}
            disabled={!ai || Boolean(unavailable)}
            onClick={generate}
          >
            {text ? <RefreshCw /> : <Sparkles />}
            {text ? "Regenerate" : "Get feedback"}
          </Button>
        )}
      </CardHeader>
      {(text || problem || unavailable) && (
        <CardContent className="flex flex-col gap-3">
          {problem && (
            <p className="flex items-start gap-2 text-sm text-destructive">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {problem.message}
                {problem.hint && <span className="block text-muted-foreground">{problem.hint}</span>}
              </span>
            </p>
          )}
          {!text && !problem && unavailable && (
            <p className="text-sm text-muted-foreground">
              {unavailable}.{" "}
              <Link href="/settings" className="underline underline-offset-2">
                Check Settings › AI coach
              </Link>
            </p>
          )}
          {text && <Markdown>{text}</Markdown>}
        </CardContent>
      )}
    </Card>
  );
}
