import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listActivities } from "@/lib/queries/activities";
import { getThread } from "@/lib/queries/coach";
import { ChatView } from "./chat-view";

export async function generateMetadata({ params }: PageProps<"/coach/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: getThread(id)?.title ?? "Coach" };
}

export default async function ThreadPage({ params, searchParams }: PageProps<"/coach/[id]">) {
  const { id } = await params;
  const { q } = await searchParams;
  const thread = getThread(id);
  if (!thread) notFound();
  const activity = thread.context.activityId ? listActivities().find((a) => a.id === thread.context.activityId) : null;

  return (
    <ChatView
      thread={thread}
      activity={activity ? { id: activity.id, name: activity.name, date: activity.startLocal } : null}
      initialQuestion={typeof q === "string" ? q : undefined}
    />
  );
}
