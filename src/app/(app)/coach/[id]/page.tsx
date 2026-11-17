import type { Metadata } from "next";
import { ChatPage } from "./chat-page";

export const metadata: Metadata = { title: "Conversation" };

export default async function ThreadPage({ params, searchParams }: PageProps<"/coach/[id]">) {
  const { id } = await params;
  const { q } = await searchParams;
  return <ChatPage id={id} initialQuestion={typeof q === "string" ? q : undefined} />;
}
