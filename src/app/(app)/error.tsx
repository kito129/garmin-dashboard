"use client";

import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { reportBrowserError } from "@/lib/sentry-browser";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    void reportBrowserError(error);
  }, [error]);

  return (
    <EmptyState icon={TriangleAlert} title="Something went wrong">
      <p>This page failed to load. Try again, or come back in a moment.</p>
      {error.digest && <p className="mt-2 font-mono text-xs">Reference: {error.digest}</p>}
      <Button className="mt-4" onClick={() => retry()}>
        Try again
      </Button>
    </EmptyState>
  );
}
