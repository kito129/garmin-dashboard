import { connection } from "next/server";
import { SentryInit } from "@/components/sentry-init";

// Reads SENTRY_DSN per request: the release images are built before any DSN exists, so it cannot be inlined at build.
export async function SentryDsn() {
  await connection();
  return <SentryInit dsn={process.env.SENTRY_DSN ?? ""} />;
}
