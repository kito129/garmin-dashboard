"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { AI_STATUS_KEY, useAiStatus } from "@/hooks/use-data";
import { AI_LANGUAGES, type AiLanguage, LANGUAGE_LABELS } from "@/lib/ai/languages";
import { ApiError, fetchJson } from "@/lib/api";
import { Row } from "./row";

const gb = (bytes: number | null) => (bytes ? `${(bytes / 1e9).toFixed(1)} GB` : null);

function Hint({ text }: { text?: string }) {
  if (!text) return null;
  // Hints quote commands in backticks; show them as code.
  return (
    <p className="text-sm">{text.split(/`([^`]+)`/).map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}</p>
  );
}

function Capabilities({ list }: { list: string[] }) {
  if (!list.length) return <span className="text-muted-foreground">–</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((c) => (
        <Badge key={c} variant={c === "tools" ? "default" : "secondary"}>
          {c}
        </Badge>
      ))}
    </span>
  );
}

export function AiCoachCard() {
  const queryClient = useQueryClient();
  const { data: ai, isLoading } = useAiStatus();
  const [test, setTest] = useState<{ ms: number; text: string } | null>(null);

  const save = useMutation({
    mutationFn: ({ key, value }: { key: string; value: unknown }) =>
      fetchJson(`/api/settings/${key}`, { method: "PUT", body: JSON.stringify({ value }) }),
    onSuccess: () => {
      setTest(null);
      void queryClient.invalidateQueries({ queryKey: AI_STATUS_KEY });
    },
    onError: (e) => toast.error(`Could not save: ${e.message}`),
  });
  const runTest = useMutation({
    mutationFn: () => fetchJson<{ ms: number; text: string }>("/api/ai/test", { method: "POST" }),
    onSuccess: setTest,
    onError: (e) => toast.error(e.message, { description: e instanceof ApiError ? e.hint : undefined }),
  });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>AI coach</CardTitle>
          <CardDescription>
            Activity feedback, the coach chat and training plans run on a model served by Ollama. Local models keep your
            data on this machine.
          </CardDescription>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={!ai?.features.feedback || runTest.isPending}
          onClick={() => runTest.mutate()}
        >
          <Sparkles className={runTest.isPending ? "animate-pulse" : undefined} />
          {runTest.isPending ? "Waiting for the model…" : "Test"}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {isLoading || !ai ? (
          <Skeleton className="h-40 w-full" />
        ) : !ai.reachable ? (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>Ollama is not reachable at {ai.baseUrl}</AlertTitle>
            <AlertDescription className="flex flex-col gap-1">
              <Hint text={ai.error?.hint} />
              <p className="text-sm">
                Install it from ollama.com, then run <code>ollama pull {ai.model}</code>. Everything else in the app
                works without it.
              </p>
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {ai.error && (
              <Alert variant="destructive">
                <CircleAlert />
                <AlertTitle>{ai.error.message}</AlertTitle>
                <AlertDescription>
                  <Hint text={ai.error.hint} />
                </AlertDescription>
              </Alert>
            )}
            <dl>
              <Row label="Ollama">
                <span className="inline-flex items-center gap-1.5">
                  <CircleCheck className="size-4 text-status-success" aria-hidden /> {ai.version}
                  <span className="text-xs text-muted-foreground">· {ai.baseUrl}</span>
                </span>
              </Row>
              <Row label="Model">
                <Select
                  value={ai.installed ? ai.model : undefined}
                  onValueChange={(value) => save.mutate({ key: "ai.model", value })}
                >
                  <SelectTrigger size="sm" className="w-full max-w-80">
                    <SelectValue placeholder={`${ai.model} (not installed)`} />
                  </SelectTrigger>
                  <SelectContent>
                    {ai.models.map((m) => (
                      <SelectItem key={m.name} value={m.name}>
                        {m.name}
                        <span className="text-xs text-muted-foreground">
                          {[
                            m.cloud ? "cloud" : gb(m.sizeBytes),
                            m.capabilities.includes("tools") ? "tools" : "no tools",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Row>
              <Row label="Capabilities">
                <Capabilities list={ai.capabilities} />
              </Row>
              <Row label="Features">
                <span className="text-muted-foreground">
                  Feedback {ai.features.feedback ? "on" : "off"} · Chat{" "}
                  {ai.features.chat ? "on" : ai.features.feedback ? "off (needs a model with tools)" : "off"}
                </span>
              </Row>
              <Row label="Cloud models">
                <span className="flex items-start gap-2">
                  <Switch
                    size="sm"
                    checked={ai.allowCloud}
                    onCheckedChange={(value) => save.mutate({ key: "ai.allowCloud", value })}
                    aria-label="Allow Ollama Cloud models"
                  />
                  <span className="text-xs text-muted-foreground">
                    {ai.allowCloud ? (
                      "Allowed: with a :cloud model your training data is sent to ollama.com."
                    ) : (
                      <>
                        Refused: nothing leaves this machine. Enabling them needs <code>ollama signin</code>.
                      </>
                    )}
                  </span>
                </span>
              </Row>
              <Row label="Feedback language">
                <Select
                  value={ai.language}
                  onValueChange={(value) => save.mutate({ key: "ai.language", value: value as AiLanguage })}
                >
                  <SelectTrigger size="sm" className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AI_LANGUAGES.map((l) => (
                      <SelectItem key={l} value={l}>
                        {LANGUAGE_LABELS[l]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Row>
              <Row label="After each sync">
                <span className="flex items-start gap-2">
                  <Switch
                    size="sm"
                    checked={ai.autoFeedback}
                    onCheckedChange={(value) => save.mutate({ key: "ai.autoFeedback", value })}
                    aria-label="Write feedback on new activities after each sync"
                  />
                  <span className="text-xs text-muted-foreground">
                    Write the coach&apos;s take on new activities automatically (last 3 days, up to 5 per sync), in the
                    background.
                  </span>
                </span>
              </Row>
              <Row label="Context">
                <span className="text-muted-foreground">{ai.numCtx.toLocaleString("en")} tokens (AI_NUM_CTX)</span>
              </Row>
              {test && (
                <Row label="Last test">
                  “{test.text}” <span className="text-xs text-muted-foreground">· {(test.ms / 1000).toFixed(1)} s</span>
                </Row>
              )}
            </dl>
          </>
        )}
      </CardContent>
    </Card>
  );
}
