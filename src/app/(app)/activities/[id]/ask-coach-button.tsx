"use client";

import { MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStartConversation } from "@/hooks/use-start-conversation";

export function AskCoachButton({ activityId }: { activityId: number }) {
  const start = useStartConversation();
  return (
    <Button size="sm" variant="outline" disabled={start.isPending} onClick={() => start.mutate({ activityId })}>
      <MessagesSquare />
      Ask the coach
    </Button>
  );
}
