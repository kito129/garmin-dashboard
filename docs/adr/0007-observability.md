---
status: proposed
date: 2026-12-07
decision-makers: owner
---

# 0007: Observability

## Context and Problem

The app has no logger: 13 `console.*` calls print plain tagged strings with no level, request id or job id. `route()` logs only unexpected 500s, so handled 4xx/503 errors and client-side errors leave no trace. There is no error boundary and no cheap liveness check (`/api/status` calls Garmin). Agents now build features and must check their own work, so they need to read logs, traces and errors during the feature loop, locally and after each deploy. The owner chose to keep telemetry on the VPS (2026-12-03).

## Considered Options

1. Self-hosted on the VPS: Grafana, Loki, Tempo, Prometheus, plus GlitchTip for errors.
2. Grafana Cloud Free plus Sentry Developer, with one collector on the VPS.
3. A lighter single tool (OpenObserve, SigNoz).

## Decision Outcome

Option 1, the owner's choice.

**Instrumentation**

- Every service uses OpenTelemetry:
  - web: `@vercel/otel` `registerOTel()` in `instrumentation.ts`;
  - api and worker: run under `opentelemetry-instrument`, which covers FastAPI, SQLAlchemy, httpx and psycopg. Procrastinate has no instrumentor, so a small decorator opens one span per task.
- Logs are JSON on stdout with `trace_id` and `span_id`.
- `service.version` is the git SHA, baked into the image at build time.

**Health and errors**

- The api answers `/healthz` (liveness) and `/readyz` (database).
- Next has `error.tsx` and `global-error.tsx`. Errors go to GlitchTip through the Sentry SDKs (`sentry-sdk[fastapi]`, `@sentry/nextjs` with `onRequestError`). `@vercel/otel` stays the only tracer provider.

**Where telemetry goes**

- Locally, to `grafana/otel-lgtm` in docker compose (about 2 GB).
- In prod, to the self-hosted stack on the VPS, reachable only over Tailscale, with retention set (ADR-0004 budgets the RAM).

**Uptime and alerts**

- Uptime is checked from outside the VPS (UptimeRobot or Better Stack free tier).
- Grafana sends alerts to Telegram: 5xx rate above 2 % for 5 minutes, failed jobs, worker down.

**Agent access**

- `.mcp.json` lists `grafana-local`, `grafana-prod` (`mcp-grafana --disable-write` with a Viewer token) and `glitchtip`. Tokens come from the environment through `${VAR}`.
- Nobody has confirmed that a GlitchTip token can exclude writes, so Claude Code enforces read-only itself: `.claude/settings.json` `permissions.deny` lists the MCP write tools (`mcp__glitchtip__update_issue`, and the Grafana write tools as a backstop).
- The owner's Mac joins the tailnet so the prod servers are reachable.

## Consequences

- The VPS needs 8 GB; the stack adds about 2.5 GB.
- Upgrades, retention and disk use of the telemetry stack are the owner's job (the M5 operations spike).
- Logs, spans and error events never carry request bodies, tokens, API keys, emails or health values. GlitchTip runs with `send_default_pii=False`, and GenAI prompt and completion capture stays off in prod. Text read from logs is untrusted data for agents.
- LLM calls are traced as GenAI spans in Tempo. Langfuse is not used: it needs ClickHouse, which is too heavy for this VPS.

## More Information

- Research of 2026-12-03 in `docs/superpowers/plans/2026-12-02-beta-roadmap-process.md` ("Observability research").
- grafana/docker-otel-lgtm: https://github.com/grafana/docker-otel-lgtm
- mcp-grafana (v2.2.0): https://github.com/grafana/mcp-grafana
- GlitchTip install and MCP: https://glitchtip.com/documentation/install, https://glitchtip.com/documentation/mcp
- Next.js OpenTelemetry guide (2026-11-17): https://nextjs.org/docs/app/guides/open-telemetry
