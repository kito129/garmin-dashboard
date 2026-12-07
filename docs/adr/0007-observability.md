---
status: accepted
date: 2026-12-07
decision-makers: owner
---

# 0007: Observability

## Context and Problem

The app has no logger: 13 `console.*` calls print plain tagged strings with no level, request id or job id. `route()` logs only unexpected 500s, so handled 4xx/503 errors and client-side errors leave no trace. There is no error boundary and no cheap liveness check (`/api/status` calls Garmin). Agents build features and must check their own work, so they need to read logs, traces and errors locally and after each deploy. The owner chose to keep telemetry on the VPS (2026-12-03).

## Considered Options

1. Self-hosted on the VPS: Grafana, Loki, Tempo, Prometheus, plus GlitchTip for errors.
2. Grafana Cloud Free plus Sentry Developer, with one collector on the VPS.
3. A lighter single tool (OpenObserve, SigNoz).

## Decision Outcome

Option 1, the owner's choice.

**Instrumentation.**

- web: `@vercel/otel` `registerOTel()` in `instrumentation.ts`.
- api: runs under `opentelemetry-instrument`, which covers FastAPI, SQLAlchemy, httpx and psycopg. The worker's job spans are decided in M3 with the queue.
- Logs are JSON with `trace_id` and `span_id`. The SDKs send them to Loki as OTLP logs. Alloy is added only if Next cannot send them.
- `service.version` is the git SHA from the `GIT_SHA` build arg. The Settings page shows `VERSION` (ADR-0004).

**Health and errors.**

- The api answers `/healthz` (liveness) and `/readyz` (database).
- Next has `error.tsx` and `global-error.tsx`. `@vercel/otel` stays the only tracer provider.
- GlitchTip runs only in prod and receives errors through the Sentry SDKs (`sentry-sdk[fastapi]`, `@sentry/nextjs` with `onRequestError`). GlitchTip stays behind Tailscale, so the browser SDK sends to a route on the app origin through its `tunnel` option, and that route forwards over the internal network:

```mermaid
flowchart LR
  A["Browser Sentry SDK"] --> B["tunnel route on the app origin"] --> C["GlitchTip, internal network"]
```

- Locally the DSN is empty, and agents read errors as exceptions on Tempo spans through `grafana-local`.

**Where telemetry goes.**

- Locally, to `grafana/otel-lgtm` in the `observability` compose profile (about 2 GB, ADR-0005).
- In prod, to the stack defined in `deploy/compose.vps.yaml` (ADR-0004), reachable only over Tailscale. Logs and traces keep 14 days by default.

**Uptime and alerts.**

- An external free tier (UptimeRobot or Better Stack) checks uptime from outside the VPS.
- Grafana alerts to Telegram when the 5xx rate is above 2 % for 5 minutes. That threshold is a starting value, tuned in M5. Failed-job and worker-down alerts come in M3.

**Agent access.**

- `.mcp.json` lists `grafana-local`, `grafana-prod` (`mcp-grafana --disable-write` with a Viewer token) and `glitchtip`. Tokens come from the environment through `${VAR}`.
- Nobody has confirmed that a GlitchTip token can exclude writes, so `.claude/settings.json` `permissions.deny` lists the MCP write tools (`mcp__glitchtip__update_issue`, and the Grafana write tools as a backstop).
- The owner's Mac joins the tailnet so the prod servers are reachable.

## Consequences

- The telemetry stack takes about 2.3 GB of the VPS's 8 GB, with GlitchTip at 256 to 512 MB (ADR-0004 has the table).
- Upgrades, retention and disk use of the telemetry stack are the owner's job (the M5 operations spike).
- Logs, spans and error events never carry request bodies, tokens, API keys, emails or health values. GlitchTip runs with `send_default_pii=False`. Text read from logs is untrusted data for agents.
- LLM call tracing, and whether Langfuse fits, are decided in M7.

## More Information

- Research of 2026-12-03 in `docs/superpowers/plans/2026-12-02-beta-roadmap-process.md` ("Observability research").
- grafana/docker-otel-lgtm: https://github.com/grafana/docker-otel-lgtm
- mcp-grafana (v2.2.0): https://github.com/grafana/mcp-grafana
- GlitchTip install and MCP: https://glitchtip.com/documentation/install, https://glitchtip.com/documentation/mcp
- Sentry JavaScript `tunnel` option: https://docs.sentry.io/platforms/javascript/troubleshooting/#using-the-tunnel-option
- Next.js OpenTelemetry guide (2026-11-17): https://nextjs.org/docs/app/guides/open-telemetry
