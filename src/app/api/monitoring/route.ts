import { HttpError, route } from "../_lib/http";

const MAX_ENVELOPE_BYTES = 1024 * 1024;

type Target = { origin: string; project: string; key: string };

function parseDsn(dsn: string): Target | null {
  try {
    const url = new URL(dsn);
    const project = url.pathname.split("/").filter(Boolean).pop();
    return project ? { origin: url.origin, project, key: url.username } : null;
  } catch {
    return null;
  }
}

// The first line of an envelope is a JSON header; the rest can be binary, so only that line is decoded.
function headerDsn(envelope: Uint8Array): string | null {
  const end = envelope.indexOf(10);
  try {
    const header: unknown = JSON.parse(new TextDecoder().decode(envelope.subarray(0, end < 0 ? undefined : end)));
    const dsn = typeof header === "object" && header !== null && "dsn" in header ? header.dsn : null;
    return typeof dsn === "string" ? dsn : null;
  } catch {
    return null;
  }
}

// Browser events reach GlitchTip through this route because GlitchTip is only reachable from the server side.
export const POST = route(async (request) => {
  const configured = parseDsn(process.env.SENTRY_DSN ?? "");
  if (!configured) throw new HttpError(404, "Not found");

  const envelope = new Uint8Array(await request.arrayBuffer());
  if (envelope.length > MAX_ENVELOPE_BYTES) throw new HttpError(413, "Envelope too large");

  const sent = parseDsn(headerDsn(envelope) ?? "");
  if (
    !sent ||
    sent.origin !== configured.origin ||
    sent.project !== configured.project ||
    sent.key !== configured.key
  ) {
    throw new HttpError(400, "Unexpected DSN");
  }

  try {
    const upstream = await fetch(`${configured.origin}/api/${configured.project}/envelope/`, {
      method: "POST",
      // GlitchTip does not read the DSN in the envelope header: without the key here it answers 403.
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${configured.key}`,
      },
      body: envelope.buffer as ArrayBuffer,
    });
    return new Response(null, { status: upstream.status });
  } catch {
    throw new HttpError(502, "Error tracker unreachable");
  }
});
