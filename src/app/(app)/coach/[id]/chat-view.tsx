"use client";

import { useChat } from "@ai-sdk/react";
import { useQueryClient } from "@tanstack/react-query";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowUp, CircleAlert, Loader2, MessageSquarePlus, Search, Sparkles, Square, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Markdown } from "@/components/markdown";
import { PageHeader } from "@/components/page-header";
import { ProposalCard } from "@/components/plan/proposal-card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAiStatus } from "@/hooks/use-ai";
import { coachKeys, useDeleteThread, useStartConversation } from "@/hooks/use-coach";
import { useWaitingLabel } from "@/hooks/use-waiting-label";
import { parseAiError } from "@/lib/ai/client-errors";
import { toolLabel } from "@/lib/ai/tool-labels";
import { fetchJson } from "@/lib/api";
import { formatDate } from "@/lib/metrics/units";
import type { Thread } from "@/lib/queries/coach";
import { cn } from "@/lib/utils";

type Part = UIMessage["parts"][number];
type ToolPart = {
  type: string;
  state: string;
  output?: Record<string, unknown>;
  errorText?: string;
  toolName?: string;
};

const toolNameOf = (part: Part) =>
  part.type === "dynamic-tool"
    ? ((part as ToolPart).toolName ?? "tool")
    : part.type.startsWith("tool-")
      ? part.type.slice(5)
      : null;

function ToolChip({ part }: { part: Part }) {
  const p = part as ToolPart;
  const name = toolNameOf(part)!;
  const state = p.state === "output-available" ? "done" : p.state === "output-error" ? "error" : "running";
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs text-muted-foreground",
        state === "error" && "border-destructive/40 text-destructive",
      )}
      title={state === "error" ? p.errorText : undefined}
    >
      {state === "running" ? (
        <Loader2 className="size-3 animate-spin" aria-hidden />
      ) : (
        <Search className="size-3" aria-hidden />
      )}
      {toolLabel(name, state, p.output)}
    </span>
  );
}

function Message({ message }: { message: UIMessage }) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    return <div className="ml-auto max-w-[85%] rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap">{text}</div>;
  }
  return (
    <div className="flex gap-2">
      <Sparkles className="mt-1 size-4 shrink-0 text-brand" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {message.parts.map((part, i) =>
          part.type === "text" ? (
            <Markdown key={i} className="text-foreground">
              {part.text}
            </Markdown>
          ) : toolNameOf(part) ? (
            <div key={i} className="flex flex-col gap-2">
              <ToolChip part={part} />
              {toolNameOf(part) === "proposePlanChanges" &&
                typeof (part as ToolPart).output?.proposalId === "number" && (
                  <ProposalCard id={(part as ToolPart).output!.proposalId as number} compact />
                )}
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

export function ChatView({
  thread,
  activity,
  initialQuestion,
}: {
  thread: Thread;
  activity: { id: number; name: string | null; date: string } | null;
  initialQuestion?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: ai } = useAiStatus();
  const start = useStartConversation();
  const deleteThread = useDeleteThread();
  const [input, setInput] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  // Only the new question is sent; the server holds the history.
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `/api/coach/${thread.id}/chat`,
        prepareSendMessagesRequest: ({ messages }) => ({ body: { message: messages.at(-1) } }),
      }),
    [thread.id],
  );
  const { messages, sendMessage, status, stop, error, regenerate, clearError } = useChat({
    id: thread.id,
    messages: thread.messages,
    transport,
    onFinish: () => void queryClient.invalidateQueries({ queryKey: coachKeys.all }),
  });

  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const waiting =
    status === "submitted" ||
    (status === "streaming" &&
      last?.role === "assistant" &&
      !last.parts.some((p) => p.type === "text" || toolNameOf(p)));
  const waitingLabel = useWaitingLabel(waiting);
  const unavailable =
    ai && !ai.features.chat
      ? ai.features.feedback
        ? `${ai.model} has no tool calling, which the coach needs.`
        : (ai.error?.message ?? "The AI coach is not available.")
      : ai?.busy
        ? `The coach is busy: ${ai.busy.label}. Try again when it is done.`
        : null;
  const problem = error ? parseAiError(error) : null;

  const send = (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    clearError();
    void sendMessage({ text: question });
    setInput("");
  };

  // A question chosen on the Coach page is sent once, then removed from the address.
  useEffect(() => {
    if (!initialQuestion || sentInitial.current || messages.length || !ai?.features.chat) return;
    sentInitial.current = true;
    void sendMessage({ text: initialQuestion });
    router.replace(`/coach/${thread.id}`);
  }, [initialQuestion, messages.length, ai?.features.chat, sendMessage, router, thread.id]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  const stopAnswer = () => {
    void stop();
    void fetchJson(`/api/coach/${thread.id}/stop`, { method: "POST" }).catch(() => {});
  };

  const remove = async () => {
    if (!window.confirm("Delete this conversation?")) return;
    await fetchJson(`/api/coach/${thread.id}`, { method: "DELETE" });
    void queryClient.invalidateQueries({ queryKey: coachKeys.all });
    router.push("/coach");
  };

  return (
    <>
      <PageHeader
        title={thread.title}
        description={
          activity ? (
            <>
              About{" "}
              <Link href={`/activities/${activity.id}`} className="hover:underline">
                {activity.name ?? "an activity"}
              </Link>{" "}
              · {formatDate(activity.date)}
            </>
          ) : (
            <Link href="/coach" className="hover:underline">
              All conversations
            </Link>
          )
        }
      >
        <Button size="sm" variant="outline" disabled={start.isPending} onClick={() => start.mutate({})}>
          <MessageSquarePlus />
          New
        </Button>
        <Button size="sm" variant="ghost" onClick={remove} aria-label="Delete conversation">
          <Trash2 />
        </Button>
      </PageHeader>

      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4">
        {messages.length === 0 && !busy && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {activity
              ? "Ask anything about this activity, or about your training around it."
              : "Ask about your training, recovery or fitness."}
          </p>
        )}
        {messages.map((m) => (
          <Message key={m.id} message={m} />
        ))}
        {waiting && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> {waitingLabel}
          </p>
        )}
        {problem && (
          <div className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="flex-1">
              {problem.message}
              {problem.hint && <span className="block text-muted-foreground">{problem.hint}</span>}
            </span>
            {last?.role === "user" && (
              <Button size="sm" variant="outline" onClick={() => void regenerate()}>
                Retry
              </Button>
            )}
          </div>
        )}
        <div ref={bottom} />
      </div>

      <div className="sticky bottom-0 border-t bg-background/95 backdrop-blur">
        <form
          className="mx-auto flex w-full max-w-3xl items-end gap-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={2}
            maxLength={4000}
            disabled={Boolean(unavailable)}
            placeholder={unavailable ?? "Ask your coach… (Enter to send, Shift+Enter for a new line)"}
            className="min-h-11 resize-none"
            aria-label="Your question"
          />
          {busy ? (
            <Button type="button" size="icon" variant="outline" onClick={stopAnswer} aria-label="Stop the answer">
              <Square />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={!input.trim() || Boolean(unavailable)} aria-label="Send">
              <ArrowUp />
            </Button>
          )}
        </form>
        {unavailable && (
          <p className="mx-auto max-w-3xl px-3 pb-3 text-xs text-muted-foreground">
            <Link href="/settings" className="underline underline-offset-2">
              Settings › AI coach
            </Link>{" "}
            shows what is missing.
          </p>
        )}
      </div>
    </>
  );
}
