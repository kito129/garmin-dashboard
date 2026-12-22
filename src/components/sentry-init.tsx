"use client";

import { useEffect } from "react";
import { initBrowserSentry } from "@/lib/sentry-browser";

export function SentryInit({ dsn }: { dsn: string }) {
  useEffect(() => initBrowserSentry(dsn), [dsn]);
  return null;
}
