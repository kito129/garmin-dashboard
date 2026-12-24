"use client";

import { useEffect } from "react";
import { reportBrowserError } from "@/lib/sentry-browser";

// Replaces the root layout, so it brings its own document and cannot use the app's styles.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    void reportBrowserError(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <main style={{ textAlign: "center" }}>
          <h1>Something went wrong</h1>
          {error.digest && <p style={{ fontFamily: "monospace" }}>Reference: {error.digest}</p>}
          <button onClick={() => retry()}>Try again</button>
        </main>
      </body>
    </html>
  );
}
