"use client";

import { useMutation } from "@tanstack/react-query";
import { Sparkles, Square } from "lucide-react";
import { useEffect } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { isGenerating, useRefreshPlanning } from "@/hooks/use-planning";
import type { GenerationState } from "@/lib/ai/plan-generator";
import { ApiError, fetchJson } from "@/lib/api";
import type { Plan } from "@/lib/contract/plans";
import type { PlanSkeleton } from "@/lib/training/skeleton";

// Where the AI coach is with writing this plan, and what to do if it stopped.
export function GenerationBanner({ plan }: { plan: Plan }) {
  const refresh = useRefreshPlanning();
  const g = plan.generation as GenerationState | null;
  const skeleton = plan.skeleton as PlanSkeleton | null;
  const pending = skeleton?.weeks.filter((w) => w.gen === "pending").map((w) => w.weekStart) ?? [];
  const running = isGenerating(g);

  // New weeks appear in the calendar as the job saves them.
  useEffect(() => {
    if (g?.done) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g?.done]);

  const act = useMutation({
    mutationFn: (action: "resume" | "template" | "cancel") =>
      action === "cancel"
        ? fetchJson(`/api/plans/${plan.id}/generate/cancel`, { method: "POST" })
        : fetchJson(`/api/plans/${plan.id}/generate`, {
            method: "POST",
            body: JSON.stringify(action === "resume" ? { mode: "ai" } : { mode: "template", weeks: pending }),
          }),
    onSuccess: (_, action) => {
      refresh();
      if (action === "template") toast.success("The remaining weeks were filled from templates");
    },
    onError: (e) => toast.error(e.message, { description: e instanceof ApiError ? e.hint : undefined }),
  });

  if (!g && !pending.length) return null;
  const stopped = !running && pending.length > 0;
  const actions = (
    <div className="mt-2 flex flex-wrap gap-2">
      <Button size="sm" disabled={act.isPending} onClick={() => act.mutate("resume")}>
        <Sparkles />
        {g ? "Resume with the AI coach" : "Write with the AI coach"}
      </Button>
      <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate("template")}>
        Fill the {pending.length} remaining weeks from templates
      </Button>
    </div>
  );

  if (running && g) {
    return (
      <Alert>
        <Sparkles />
        <AlertTitle>
          The AI coach is writing this plan: week {Math.min(g.done + 1, g.total)} of {g.total}
        </AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          <Progress value={(g.done / Math.max(1, g.total)) * 100} className="max-w-md" />
          <span>
            Each week takes a minute or more with a local model ({g.model}). Weeks appear in the calendar as they are
            written; you can leave this page.
          </span>
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            disabled={act.isPending}
            onClick={() => act.mutate("cancel")}
          >
            <Square />
            Stop
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (stopped) {
    const title =
      g?.status === "error"
        ? `The AI coach stopped: ${g.error}`
        : g?.status === "cancelled"
          ? `Stopped after ${g.done} of ${g.total} weeks`
          : g?.status === "running"
            ? "The AI coach was interrupted"
            : `${pending.length} weeks are not written yet`;
    return (
      <Alert variant={g?.status === "error" ? "destructive" : "default"}>
        <Sparkles />
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>
          {g?.hint && <p>{g.hint}</p>}
          <p>The weeks already written stay. Continue with the coach, or fill the rest from templates right away.</p>
          {actions}
        </AlertDescription>
      </Alert>
    );
  }

  if (g?.status === "done" && g.fallbacks > 0) {
    return (
      <Alert>
        <Sparkles />
        <AlertTitle>
          {g.fallbacks} of {g.total} weeks kept the template draft
        </AlertTitle>
        <AlertDescription>
          The model&apos;s answer broke the plan&apos;s rules even after retries, so those weeks use the rule-checked
          template instead. You can rebuild any week with the coach.
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}
