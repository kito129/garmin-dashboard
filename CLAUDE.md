# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

Risotto Racing Coach: a self-hosted Next.js 16 (App Router, React 19) dashboard for Garmin training and health data. It syncs from the **Garmin Connect Personal API** into a local SQLite database (Drizzle ORM) and keeps each activity's original FIT file on disk. An optional AI coach runs on a local Ollama server. There is no separate backend: server components and route handlers under `src/app/api` do everything, and the API key must never reach the browser. The UI is in English.

## Commands

```bash
npm run dev            # dev server on :3000 (predev copies the maplibre worker)
npm run check          # typecheck + lint + tests; run before committing
npm test               # vitest run (all of src/**/*.test.ts)
npx vitest run src/lib/metrics/load.test.ts          # one test file
npx vitest run src/lib/metrics/load.test.ts -t "name" # one test by name
npm run typecheck      # `next typegen && tsc --noEmit`
npm run lint
npm run build
npm run smoke          # check GARMIN_API_KEY against the real API
npm run ai:smoke       # check the Ollama setup
npm run sync -- --full # sync from the terminal (also --reparse, --fit-limit=N)
npm run db:generate    # new migration after editing src/lib/db/schema.ts
npm run gen:api        # regenerate src/lib/garmin/schema.d.ts from openapi/garmin-personal.json
```

`make` lists the Docker targets (`make up`, `make dev-up` for live reload on :3001, `make backup`, `make ai-model`). Node 24+ is required. Config comes from `.env` (see `.env.example`); `GARMIN_API_KEY` is the only required variable.

New route handlers or pages need `next typegen` (part of `npm run typecheck`) before `tsc` knows their types.

## Architecture

**Data flow:** Garmin API → `src/lib/sync` → SQLite + FIT files in `DATA_DIR` (default `./data`) → server components / route handlers → browser. Pages read from the local cache, never from Garmin.

**Startup hooks** (easy to miss because nothing imports them):

- `src/instrumentation.ts` starts the background sync scheduler (`src/lib/sync/scheduler.ts`, every `SYNC_INTERVAL_MINUTES`, skipped during `next build`).
- `src/proxy.ts` is the Next 16 replacement for middleware: when `DASHBOARD_PASSWORD` is set it redirects pages to `/login` and returns 401 for `/api/*` without a valid session cookie (`src/lib/auth.ts`).
- `src/lib/db/index.ts` opens the DB lazily (a `globalThis` singleton) and runs the `drizzle/` migrations on open, so schema changes need only `db:generate`, not a manual migrate step. Tests use `createDb(":memory:")`.

**Sync (`src/lib/sync`):** `run.ts` orchestrates activities, FIT download/parse and daily health. Only one sync runs at a time, enforced by a lease row in the DB (`src/lib/jobs/lease.ts`). The Garmin key is exchanged for a 24h token that is cached in `sync_state.garmin_token`; Garmin returns 429 if tokens are requested too often, so never request tokens per request or process. The first sync reads the whole history, later ones the last 30 days. Activities imported as GPX have no FIT and are marked `missing`.

**Data access:** all DB reads and writes live in `src/lib/queries/*` (including the key/value `settings` table). Derived numbers live in `src/lib/metrics/*` (load, zones, splits, best efforts, compare) and `src/lib/training/*` (CTL/ATL/TSB fitness, VDOT, plan skeleton/templates/validation, FIT and .ics export). Garmin does not provide VO₂ max, training status or readiness, so these are computed here from per-activity load.

**FIT streams:** the FIT file is the only source of second-by-second data. The stream `t` is wall-clock elapsed time and includes pauses, so route sports should use distance as the x-axis.

**AI coach (`src/lib/ai`):** Ollama only, via `ai` v7 (Vercel AI SDK) and `ai-sdk-ollama`.

- Every model call goes through `prepareModel` in `provider.ts`, which keeps `num_ctx` identical between requests (a different value makes Ollama reload the model), refuses `:cloud` models unless the `ai.allowCloud` setting is on, and checks capabilities (chat and plans need tool calling, e.g. gpt-oss; gemma3 can only write feedback).
- Chat uses the AI SDK data stream protocol (not plain text) so mid-stream errors reach the UI.
- The model never writes plan rows: it creates proposals (`queries/proposals.ts`) that the user applies.
- Background AI work (plan generation, reviews, automatic feedback) runs one job at a time through the lease in `jobs/ai-job.ts`.

**UI:**

- `src/app/(app)/*` are the pages (dashboard, activities, compare, trends, health, plan, coach, settings); `src/components/ui` is shadcn.
- Dashboard widgets are declared in `components/dashboard/registry.tsx` and typed by `lib/dashboard-layout.ts`; the layout is saved server-side.
- Colors live in one place, `lib/chart-theme.ts` (Material hues from `lib/material.ts`, one hue per concept). ECharts draws on canvas and reads that palette directly; `<ColorTokens />` in the root layout turns the groups HTML reads (sport, metric, series, intensity, status) into CSS variables (`--sport-running`, `--status-done`, ...), and `globals.css` maps them to Tailwind utilities (`bg-status-done`; `palette-css.test.ts` keeps that list complete). Never write a hex or a Tailwind palette class (`bg-red-500`) for a data color: add it to the palette. Chart option builders (`components/charts/*-option.ts`, `splits-bars.ts`) are pure functions and are unit tested.
- Client data fetching goes through TanStack Query hooks in `src/hooks`.

## Conventions

- Tests sit next to the code as `*.test.ts` (node environment, `@` aliases `src`); there is no component test setup.
- `drizzle/` migrations are generated, don't hand-edit them. Never commit `.env`, `data/` or `backups/`.
- The `.gitignore` began as a Python template; its patterns are anchored to the repo root, but check `git status` for new untracked files before committing.

## Working rules

- Never create a git worktree in this repo. Features live on plain branches in this folder, where the owner runs the app. This overrides `superpowers:using-git-worktrees` and `feature-dev`. `.claude/settings.json` denies `git worktree add`.
- One commit per logical step. Before each commit: `git branch --show-current` (other sessions can switch branches here), then `npm run check` gated on its own exit code (never piped through `tail` or `grep`), then `git status` for untracked files. Never stage `.env`, `data/` or `backups/`. Do not push unless asked.
- See a change working on a copy of production data with the `run-prod-copy` skill. Never touch the production container.
- Use the `db-migration` skill when editing `src/lib/db/schema.ts` and the `tranche-step` skill when continuing an approved multi-milestone plan.
- Text written for people (commit messages, PR bodies, docs, memory files) follows the `unslop` skill.

## Engineering principles

Adapted from [andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills) (MIT).

1. Think before coding. State assumptions. If a request has several readings, list them and ask instead of picking one silently.
2. Simplicity first. Write the least code that solves the problem: no unrequested features, no abstraction for a single use, no configuration nobody asked for. Derived numbers here are pure functions in `lib/metrics` and `lib/training`, not classes or services.
3. Surgical changes. Every changed line must trace to the request. Match the existing style. Mention unrelated dead code, don't delete it. Remove only the imports and helpers your own change orphaned.
4. Verifiable goals. Turn a task into a check: a failing test first, then the fix. In a plan, give every step its own verification.

These rules win over the skill-invocation reflex in superpowers for small work. A typo, a rename or a one-line fix skips brainstorming and goes straight to principle 4. The full process (brainstorming, then `feature-dev`) is for new features.
