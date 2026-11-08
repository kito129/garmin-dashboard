"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Activity, MessageSquarePlus, MessagesSquare, Trash2 } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiStatus } from "@/hooks/use-data";
import { useStartConversation } from "@/hooks/use-start-conversation";
import { fetchJson } from "@/lib/api";
import type { ThreadSummary } from "@/lib/queries/coach";

export const THREADS_KEY = ["coach-threads"];

const SUGGESTIONS = [
  "How did my last week of training go?",
  "Am I recovered enough for a hard session tomorrow?",
  "Compare my last two runs on the same route.",
  "How has my running fitness changed over the last three months?",
];

export function CoachView() {
  const queryClient = useQueryClient();
  const { data: ai } = useAiStatus();
  const { data: threads, isLoading } = useQuery({
    queryKey: THREADS_KEY,
    queryFn: () => fetchJson<ThreadSummary[]>("/api/coach"),
  });
  const start = useStartConversation();
  const remove = useMutation({
    mutationFn: (id: string) => fetchJson(`/api/coach/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: THREADS_KEY }),
  });
  const chatOff = ai && !ai.features.chat;

  return (
    <>
      <PageHeader title="Coach" description="Ask your AI coach about your training, recovery and fitness">
        <Button size="sm" disabled={start.isPending} onClick={() => start.mutate({})}>
          <MessageSquarePlus />
          New conversation
        </Button>
      </PageHeader>
      <div className="flex flex-col gap-4 p-4">
        {chatOff && (
          <p className="text-sm text-muted-foreground">
            {ai.features.feedback
              ? `${ai.model} has no tool calling, which the coach needs to look up your data.`
              : `${ai.error?.message ?? "The AI coach is not available"}.`}{" "}
            <Link href="/settings" className="underline underline-offset-2">
              Check Settings › AI coach
            </Link>
          </p>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Start with a question</CardTitle>
            <CardDescription>
              The coach looks up your activities, health data and fitness before it answers.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((question) => (
              <Button
                key={question}
                variant="outline"
                size="sm"
                className="h-auto py-1.5 whitespace-normal"
                disabled={start.isPending}
                onClick={() => start.mutate({ question })}
              >
                {question}
              </Button>
            ))}
          </CardContent>
        </Card>

        {isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : !threads?.length ? (
          <EmptyState icon={MessagesSquare} title="No conversations yet">
            Your conversations with the coach are kept here, so you can come back to them.
          </EmptyState>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Conversations</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col divide-y text-sm">
                {threads.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 py-1.5">
                    <Link
                      href={`/coach/${t.id}`}
                      className="-mx-2 flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1 hover:bg-muted/50"
                    >
                      {t.context.activityId ? (
                        <Activity className="size-4 shrink-0 text-muted-foreground" aria-label="About an activity" />
                      ) : null}
                      <span className="truncate font-medium">{t.title}</span>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                        {t.messages} messages · {formatDistanceToNow(t.updatedAt, { addSuffix: true })}
                      </span>
                    </Link>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      aria-label={`Delete “${t.title}”`}
                      onClick={() => remove.mutate(t.id)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
