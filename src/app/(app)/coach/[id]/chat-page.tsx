"use client";

import { useQuery } from "@tanstack/react-query";
import { SearchX } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { APP_SHORT_NAME } from "@/components/brand";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { threadQuery } from "@/hooks/use-coach";
import { ApiError, errorToast } from "@/lib/api";
import { ChatView } from "./chat-view";

function ChatSkeleton() {
  return (
    <>
      <PageHeader title={<Skeleton className="h-5 w-48" />} />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
        <Skeleton className="ml-auto h-10 w-2/3" />
        <Skeleton className="h-24" />
      </div>
    </>
  );
}

export function ChatPage({ id, initialQuestion }: { id: string; initialQuestion?: string }) {
  const { data, error } = useQuery(threadQuery(id));
  const title = data?.title;

  // The page's static title is "Conversation"; once loaded, show the thread title in the title template's format.
  useEffect(() => {
    if (title) document.title = `${title} · ${APP_SHORT_NAME}`;
  }, [title]);

  // Only before the first load: once the chat is mounted, a refetch or its error must not unmount it, which
  // would cut a running answer.
  if (data === undefined) {
    if (error instanceof ApiError && error.status === 404) {
      return (
        <>
          <PageHeader title="Conversation" />
          <EmptyState icon={SearchX} title="Conversation not found">
            <p>There is no conversation with this id. It may have been deleted.</p>
            <Button asChild className="mt-4">
              <Link href="/coach">All conversations</Link>
            </Button>
          </EmptyState>
        </>
      );
    }
    if (error) {
      return (
        <>
          <PageHeader title="Conversation" />
          <EmptyState icon={SearchX} title="Could not load the conversation">
            {errorToast(error).message}
          </EmptyState>
        </>
      );
    }
    return <ChatSkeleton />;
  }

  return <ChatView key={id} thread={data} activity={data.activity} initialQuestion={initialQuestion} />;
}
