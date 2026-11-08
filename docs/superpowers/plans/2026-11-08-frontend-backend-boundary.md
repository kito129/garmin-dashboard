# Frontend/backend boundary refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Continue tranche by tranche with the `tranche-step` skill: stop after each tranche.

**Goal:** Make the HTTP API the only path between the browser and the server code, so a later step can move `src/lib` and `src/app/api` into a separate backend without touching the UI.

**Architecture:** Today the UI reaches server logic three ways. Three server pages read SQLite directly, about 20 client components run whole-dataset computations, and about 30 queries and mutations are written inline in components. The Next 16 data-security guide (`node_modules/next/dist/docs/01-app/02-guides/data-security.md`) says to pick one data access approach and not mix them. This plan picks HTTP APIs. Route handlers become the only entry point and share one error shape and zod validation. Response types live in one contract folder. The client goes through TanStack Query `queryOptions` factories, one hook file per resource. Server Components never `fetch` their own route handlers: the Next 16 backend-for-frontend guide (`02-guides/backend-for-frontend.md`, "Caveats") says that is slower and breaks prerendering. The three server pages therefore become thin shells around client views, like every other page.

**Tech Stack:** Next.js 16.4.2 route handlers, zod 4, TanStack Query 5 (`queryOptions`, `MutationCache`), Drizzle + better-sqlite3, Vitest 4. T6 only: react-hook-form + @hookform/resolvers.

**Spec:** The user's request (2026-11-08): split responsibilities so the app can later become backend + frontend; apply CRUD, KISS and "don't reinvent the wheel"; follow the Karpathy rules in `CLAUDE.md`. Codebase findings are in the "Context" section below.

## Context

What the exploration found (file:line references checked on `main` at 0.3.0):

- **Server pages read the DB.** `app/(app)/activities/[id]/page.tsx:10-26`, `compare/page.tsx:11` and `coach/[id]/page.tsx:3-4` import `lib/queries`, `lib/ai` and `lib/metrics`. These pages also build DTOs (`buildStats`, `CompareItem`). None of this data has an HTTP endpoint: there is no `GET /api/activities/[id]`, no compare endpoint, and no GET for notes or padel scores.
- **Domain logic runs in the browser.** `trainingLoadSeries`, `personalBests`, `findSimilar` and `expandSpec` all run client-side over the full activity list. `activities-explorer.tsx:60-67` has its own UTC `rangeStart`, so date ranges can be off by one day.
- **The HTTP contract is inconsistent.** Error shapes differ between handlers. Ids are parsed three ways, and note and padel use a raw `Number()`. Some bodies are validated by hand. Unexpected errors fall through to a non-JSON 500. Lib functions build `Response`s: `ai/chat.ts:53`, `ai/feedback.ts:48`, `ai/errors.ts:82`. Plain state changes use verb URLs (`activate`, `archive`, `apply`, `dismiss`).
- **Fetching is scattered.** About 30 inline `useQuery`/`useMutation` calls sit in components. Query keys are defined in components. `onError: toast` is repeated 22 times. `sendJson` swallows error bodies, and `annotations.tsx:17` calls raw `fetch`.
- **Response types leak DB rows.** The client imports Drizzle `$inferSelect` types through `lib/queries/*`.
- **Config and DB access are spread out.** `process.env` is read in 8 files. `sync_state` has no `queries/` module. `scripts/sync.ts` never takes the sync lease, so a CLI sync can run at the same time as the server's.
- **An overlapping branch exists.** `origin/gerrix-refactoring` (one commit, based before 0.2.0) splits the activities, compare and health views. The user chose to port only those UI splits (T0). The rest of that branch is not used.

User decisions: one plan, tranches in order, stop after each. Port gerrix's UI splits only. Add react-hook-form as optional T6.

## Global Constraints

- Node 24+, Next 16.4.2, React 19.3, zod 4. No new runtime dependency before T6. T6 adds only `react-hook-form` and `@hookform/resolvers`.
- No Server Actions, Hono, tRPC or OpenAPI generation in this work. They belong to the later backend step (see "Later").
- One branch per tranche, cut from `main`, named `chore/refactor-tN-<slug>`. The PR title uses the `refactor:` type (allowed in `.github/workflows/pr-title.yml`). No worktrees.
- One commit per task. Before each commit, run `git branch --show-current`, then `npm run check` gated on its own exit code, then `git status`. Never stage `.env`, `data/` or `backups/`. Do not push unless asked.
- No behaviour change visible to the user unless a task says so. UI copy stays English.
- Colors only through `lib/chart-theme.ts` (no hex, no Tailwind palette classes).
- See each UI tranche working with the `run-prod-copy` skill (port 3010). Never touch the production container.

## Review Focus

1. **Two syncs at once.** A CLI sync started while the server syncs must exit with a message and download nothing. Test in Task 1.3.
2. **A second chat message while the coach is still answering.** The response must be a 409 JSON `{error, code: "busy"}` sent before any stream starts. A broken stream is wrong. Test in Task 1.4.
3. **A non-numeric id** such as `/api/activities/abc/note`. Expect a 404 JSON. Today `Number("abc")` gives NaN and the handler continues. Test in T2.
4. **An unexpected exception in a handler.** Expect a JSON 500 `{error}` so the toast can show it. Today Next returns an HTML 500. Test in T2.
5. **Dates near midnight.** A range computed in the browser with `toISOString()` (UTC) shifts by one day in Europe/Rome. Server ranges must use `todayLocal()`, or the client's `today`. Test in T5.

---

## T0. Port the UI splits from `gerrix-refactoring` (done)

**Status: done 2026-11-08.** Commits `02fe67f` (activities), `690e940` (compare), `c146582` (health), `3820e95` (plan fix). The task reviews and the final branch review were clean. On the prod copy, `/activities`, `/compare` and `/health` answered 200; nobody looked at them in a browser.

Branch `chore/refactor-t0-split-views`. On `main`, these three files changed after gerrix's base (247 lines), so cherry-picking would conflict. Use the gerrix files as the layout to follow (`git show origin/gerrix-refactoring:<path>`) and move today's code into them. Each task is a pure move: no new logic and no new props beyond what the split needs. These files have no component tests, so verification is `npm run check` plus a look at the page.

### Task 0.1: Split `activities-explorer.tsx`

**Files:**

- Create: `src/app/(app)/activities/activities-columns.tsx` (column defs and sort accessors), `activities-filters.tsx` (sport, range and search controls), `activities-totals.tsx` (totals row)
- Modify: `src/app/(app)/activities/activities-explorer.tsx` (state, query, composition only)

- [x] **Step 1:** Move the code into the three files, keeping gerrix's export names (`git show origin/gerrix-refactoring:'src/app/(app)/activities/activities-columns.tsx'` and the others).
- [x] **Step 2:** Run `npm run check`. Expected: exit 0.
- [x] **Step 3:** Use `run-prod-copy` and open `/activities`. Filters, sort, totals and compare selection should work as before.
- [x] **Step 4:** Commit with the message "Split the activities explorer into columns, filters and totals".

### Task 0.2: Split `compare-view.tsx`

**Files:** Create `src/app/(app)/compare/compare-panels.tsx`, `compare-picker.tsx` and `compare-stats.tsx`. Modify `compare-view.tsx`.

- [x] **Step 1:** Move the code following gerrix's layout. The `CompareItem` type stays in `compare-view.tsx` until T2 moves it.
- [x] **Step 2:** Run `npm run check`. Expected: exit 0.
- [x] **Step 3:** Use `run-prod-copy` and open `/compare?ids=<two running ids>`. Overlay chart, stats and the add-activity picker should work as before.
- [x] **Step 4:** Commit with the message "Split the compare view into panels, picker and stats".

### Task 0.3: Split `health-view.tsx`

**Files:** Create `src/app/(app)/health/health-overview.tsx`, `health-heart.tsx`, `health-hrv.tsx`, `health-sleep.tsx`, `health-stress.tsx`, `health-activity.tsx` and `health-helpers.tsx`. Modify `health-view.tsx`.

- [x] **Step 1:** Move the code following gerrix's layout. Sections that `main` added after gerrix's base go into the closest gerrix file. If none fits, add one file named after the section.
- [x] **Step 2:** Run `npm run check`. Expected: exit 0.
- [x] **Step 3:** Use `run-prod-copy` and open `/health`. Check every card, including the intraday day detail.
- [x] **Step 4:** Commit with the message "Split the health view into one file per section".

---

## T1. Keep HTTP out of `lib`, one config module (done)

**Status: done 2026-11-08.** Commits `4b36152` (env), `787569d` (queries), `f6c38da` (CLI sync lease), `5ea012b` (AI streams), `6acb95d` (HTTP helpers), `0125345` (`.catch` on the background sync, from the final review). 568 tests; `npm run build` passes. On the prod copy, 7 API routes and 4 pages answered 200, and `/api/activities/abc/note` gave a 404 JSON. Not checked: a real `npm run sync` (it would ask Garmin for a token) and `/api/status` (it calls Garmin). Carried into T2: in `ai/chat.ts`, a throw between `beginRun` and `.finally(endRun)` leaves the thread busy until a restart. The fix is a try/catch around that section that calls `endRun` and rethrows.

Branch `chore/refactor-t1-lib-boundary`, cut from `chore/refactor-t0-split-views` because T0 is not merged yet. Merge T0 first, or rebase T1 onto `main` after T0 lands. Afterwards, nothing in `src/lib` builds a `Response` or reads `process.env` outside `env.ts`. Every DB access outside the sync pipeline goes through `queries/*`.

### Task 1.1: One validated env module

**Files:**

- Create: `src/lib/env.ts`, `src/lib/env.test.ts`
- Modify: `src/lib/db/index.ts:10`, `src/lib/backup.ts:15`, `src/lib/auth.ts:11,39,41,52`, `src/lib/garmin/client.ts:60`, `src/lib/sync/scheduler.ts:7-8`, `src/lib/ai/config.ts:37-40`, `src/app/api/status/route.ts:26,60`, `.env.example` (document `API_KEY` as a deprecated alias)

**Interfaces:**

- Produces: `getEnv(): Env`, where `Env = { garminApiKey: string | undefined; dataDir: string; backupDir: string | undefined; dashboardPassword: string | undefined; authSecret: string | undefined; syncIntervalMinutes: number; ollamaBaseUrl: string | undefined; aiModel: string | undefined; aiNumCtx: number | undefined }`

`getEnv()` parses `process.env` on every call and is not a module constant. Tests stub env after import (`app/api/backup/route.test.ts:11`), and a constant would ignore those stubs. Use one `z.object` with `.catch()` fallbacks. Do not use t3-env: all these variables are server-only, so zod is enough. `instrumentation.ts` keeps reading `NEXT_RUNTIME`/`NEXT_PHASE` (framework variables), and `brand.tsx` keeps `NEXT_PUBLIC_APP_VERSION`.

- [x] **Step 1: Write the failing tests** in `env.test.ts`, using `vi.stubEnv`:
  - `"prefers GARMIN_API_KEY and falls back to API_KEY"`: with only `API_KEY=k`, `garminApiKey === "k"`.
  - `"defaults DATA_DIR to data and SYNC_INTERVAL_MINUTES to 30"`.
  - `"keeps SYNC_INTERVAL_MINUTES=0 so the scheduler can turn off"`: `syncIntervalMinutes === 0`.
  - `"falls back to 30 for a non-numeric SYNC_INTERVAL_MINUTES"`: `"abc"` gives 30. This is a deliberate behaviour change: today NaN disables the scheduler. Mention it in the commit message.
  - `"drops AI_NUM_CTX below 2048"`: `"1024"` gives `undefined`, and `"8192"` gives 8192.
- [x] **Step 2:** Run `npx vitest run src/lib/env.test.ts`. Expected: FAIL, module not found.
- [x] **Step 3:** Implement `getEnv()`, then replace every `process.env` read listed above with it. `ai/config.ts` keeps its `DEFAULT_NUM_CTX` fallback when `aiNumCtx` is undefined.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0, and the existing `auth`, `backup` and `ai/config` tests still pass.
- [x] **Step 5:** Commit with the message "Read configuration from one validated env module".

### Task 1.2: Move stray DB access into `queries/*`

**Files:**

- Create: `src/lib/queries/sync-state.ts` (contents of `src/lib/sync/state.ts`, which is deleted), `src/lib/queries/sync-state.test.ts`
- Modify: importers of `sync/state` (`garmin/client.ts:3`, `jobs/lease.ts:4`, `sync/run.ts`); `src/lib/queries/health.ts` (add `healthCoverage`); `src/lib/queries/insights.ts` (add `activitiesWithoutFeedback`, moved from `ai/auto-feedback.ts:22-41`); `src/lib/queries/activities.ts` (add `markAllFitsPending`); `src/app/api/status/route.ts:48-55`; `CLAUDE.md` (Data access line)

**Interfaces:**

- Produces: `getState(db: Db, key: string): string | null` and `setState(db: Db, key: string, value: string): void` (same signatures, new path); `healthCoverage(db?: Db): { kind: string; days: number; from: string | null; to: string | null }[]` (the exact select at `status/route.ts:51-55`, grouped by kind, so the status JSON does not change); `activitiesWithoutFeedback(db: Db = getDb(), today = todayLocal()): number[]` (unchanged, new file); `markAllFitsPending(db?: Db): void`

`sync/activities.ts`, `sync/fit.ts` and `sync/health.ts` keep their own writes. They form the ingestion pipeline and will move to the backend as a whole. Change the `CLAUDE.md` Data access line to "all DB reads and writes live in `src/lib/queries/*`, except the ingestion writes in `src/lib/sync/*`".

- [x] **Step 1: Write the failing tests:**
  - `sync-state.test.ts`: `"setState overwrites and getState reads back"`, on `createDb(":memory:")`.
  - In `queries/health.test.ts`: `"healthCoverage counts days per kind with the first and last date"`. Insert two `sleep` rows (2026-01-01, 2026-01-03) and one `hrv` row (2026-01-02). Expect `[{ kind: "hrv", days: 1, from: "2026-01-02", to: "2026-01-02" }, { kind: "sleep", days: 2, from: "2026-01-01", to: "2026-01-03" }]`, sorted by kind in the assertion.
- [x] **Step 2:** Run `npx vitest run src/lib/queries`. Expected: FAIL.
- [x] **Step 3:** Move the code, update the importers, and make `status/route.ts` call `healthCoverage()`.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0. Then `grep -rln 'from "drizzle-orm"\|db/schema' src/app` should give no output (today it lists `src/app/api/status/route.ts`).
- [x] **Step 5:** Commit with the message "Move sync state and stray queries into queries/".

### Task 1.3: The CLI sync takes the sync lease

**Files:**

- Modify: `src/lib/sync/run.ts`, `src/lib/sync/run.test.ts`, `scripts/sync.ts`

**Interfaces:**

- Consumes: `markAllFitsPending` (Task 1.2)
- Produces, all in `run.ts`. `SyncOptions = { full?: boolean; reparse?: boolean; fitLimit?: number; onFitProgress?: (done: number, total: number, id: number, status: string) => void }`. The functions:
  - `claimSync(db: Db, options: SyncOptions): { owner: string; report: SyncReport } | null` is synchronous. It acquires the lock and returns `null` if another owner holds it.
  - `runLocked(db: Db, owner: string, report: SyncReport, options: SyncOptions): Promise<SyncReport>` is today's `run()` body without the auto-feedback call. It runs activities, health, then `markAllFitsPending` if `reparse`, then FITs with `fitLimit`. It writes `last_sync`, releases the lock and returns the report.
  - `syncNow(options: SyncOptions, db: Db = getDb()): Promise<SyncReport | null>` calls `claimSync` and awaits `runLocked`. The CLI uses it.
  - `startSync(options)` keeps its synchronous `{ started, report }` return, because the scheduler `tick` and `POST /api/sync` read `started`. It calls `claimSync`. On `null` it returns `{ started: false, report: readLock(db)?.report ?? report }`. Otherwise it fires `runLocked(...).then(r => !r.error && afterSync(db))` (dynamic import, as today) and returns `{ started: true, report }`.

  Automatic AI feedback therefore runs only for server syncs, and the CLI exits when its sync is done.

- [x] **Step 1: Write the failing tests** in `run.test.ts`:
  - `"syncNow returns null while another owner holds the sync lock"`: `acquireLease(db, "sync_lock", "other", {}, 60_000)`, then `expect(await syncNow({}, db)).toBeNull()`. The mocked `syncActivities` is not called.
  - `"syncNow writes last_sync and releases the lock"`: afterwards, `getSyncStatus(db).last` is not null and `running` is false.
  - `"syncNow with reparse marks every FIT pending before the FIT step"`.
- [x] **Step 2:** Run `npx vitest run src/lib/sync/run.test.ts`. Expected: FAIL, `syncNow` is not exported.
- [x] **Step 3:** Implement `syncNow`, move `run()`'s body into it, and rewrite `scripts/sync.ts` to call `syncNow` and print the report. On `null`, print "The server is syncing right now; try again when it has finished." and exit 1.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0. Then, with the server down, run `npm run sync -- --fit-limit=1` against a copy of the data (`DATA_DIR=<scratch copy>`). Expected: a normal report.
- [x] **Step 5:** Commit with the message "Make the CLI sync take the sync lease".

### Task 1.4: AI streams return streams, not `Response`s

**Files:**

- Modify: `src/lib/ai/chat.ts:46-101`, `src/lib/ai/feedback.ts:41-84`, `src/lib/ai/chat.test.ts`, `src/lib/ai/feedback.test.ts`, `src/app/api/coach/[id]/chat/route.ts`, `src/app/api/activities/[id]/insight/route.ts`

**Interfaces:**

- Produces: `streamCoachReply(...): Promise<ReadableStream<UIMessageChunk>>` and `streamActivityFeedback(...): ReadableStream<UIMessageChunk>`, with the same arguments as today. When a run for the same key is in progress, they throw `new AiUnavailableError(<today's message>, "busy")` (the class already exists in `ai/errors.ts:14`). The routes wrap the result with `createUIMessageStreamResponse({ stream })` and send any throw through `aiErrorResponse`, which already maps `busy` to 409.

- [x] **Step 1: Update the tests first.** Existing tests that read `res` read `createUIMessageStreamResponse({ stream: await streamCoachReply(...) })` instead. Add:
  - `"streamCoachReply throws a busy AiUnavailableError while the thread is answering"`: `await expect(second).rejects.toMatchObject({ code: "busy" })`.
  - The same for `streamActivityFeedback` with `toThrow`, replacing the current 409-status assertion at `feedback.test.ts:141-142`.
- [x] **Step 2:** Run `npx vitest run src/lib/ai`. Expected: FAIL.
- [x] **Step 3:** Implement the change and update both routes. Make sure the insight route's call sits inside a `try` that returns `aiErrorResponse(e, cfg.model)`.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0. Also run `grep -rn "Response.json\|new Response\|createUIMessageStreamResponse" src/lib | grep -v "\.test\.ts"`. It should match only `src/lib/http.ts` and `src/lib/ai/errors.ts:85`, which Task 1.5 moves. Before this task it also matches `ai/chat.ts:4,53,100` and `ai/feedback.ts:1,48,78`.
- [x] **Step 5:** Commit with the message "Return UI message streams from the AI modules and let routes build the response".

### Task 1.5: HTTP helpers live with the routes

**Files:**

- Create: `src/app/api/_lib/http.ts` (moved from `src/lib/http.ts`, plus `aiErrorResponse` moved from `src/lib/ai/errors.ts:82-86`), `src/app/api/_lib/http.test.ts`
- Modify: every importer of `@/lib/http` and of `aiErrorResponse` (the 6 routes listed by `grep -rln "lib/ai/errors" src`); `scripts/ai-smoke.ts` keeps `describeAiError`

The `_lib` folder is private: Next skips `_`-prefixed folders when building routes. `DATE_RE` moves to `src/lib/dates.ts`, because `plan-schemas.ts:8` and `settings-schema.ts:16` also define it. Those two then import it, which leaves one copy.

- [x] **Step 1: Write the failing tests** in `http.test.ts`:
  - `"routeId returns 0 for a non-numeric id"`: `await routeId({ params: Promise.resolve({ id: "abc" }) })` returns 0.
  - `"readBody returns a 400 with the first issue path"`: the body `{}` against `z.object({ name: z.string() })` gives status 400 and an `error` starting with `name:`.
  - `"aiErrorResponse maps busy to 409 with code"`.
- [x] **Step 2:** Run `npx vitest run src/app/api/_lib`. Expected: FAIL, module not found.
- [x] **Step 3:** Move the files and update the imports. Delete `src/lib/http.ts`.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0. Then `grep -rn "Response.json\|new Response\|createUIMessageStreamResponse" src/lib | grep -v "\.test\.ts"` should give no output.
- [x] **Step 5:** Commit with the message "Move the HTTP helpers next to the route handlers". Open the T1 PR when asked, titled `refactor: keep HTTP out of lib and read config from one module`.

---

## T2–T6 outline

Detail each tranche into tasks like the ones above when it starts (`tranche-step`). The decisions are fixed here.

### T2. One HTTP contract (`chore/refactor-t2-http-contract`)

- **Contract folder `src/lib/contract/`**, one file per resource: `activities`, `plans`, `goals`, `injuries`, `workouts`, `proposals`, `coach`, `health`, `settings`, `sync`, `ai`. Each file holds the zod request schemas and plain TS response types. Request schemas move here from `training/plan-schemas.ts`, `injury-schemas.ts`, `build-schemas.ts`, `settings-schema.ts` and `ai/chat.ts:34` (`incomingMessage`). Inline route schemas move here too. The folder imports nothing from `db`, `queries`, `sync` or `ai`. Query functions declare these response types as their return types, so a mismatch fails `tsc`. No Drizzle row type reaches the client. The contract does not validate responses at runtime.
- **One error shape:** `ApiErrorBody = { error: string; code?: string; hint?: string }` for every non-2xx JSON response. Add `route(handler)` to `_lib/http.ts`. It catches `HttpError(status, error, code?, hint?)` and returns its JSON, and turns any other throw into a 500 `{error}`. Add `readQuery(url, schema)` for query params. Name these helpers after Hono's `HTTPException`/`onError`/`zValidator` so the backend move is mechanical. Every handler uses `routeId` (note, padel and insight included) and `readBody`.
- **CRUD:**
  - `POST plans/[id]/activate` and `archive` become `PATCH plans/[id] {status}`.
  - `POST proposals/[id]/apply` and `dismiss` become `PATCH proposals/[id] {status}`.
  - Add `GET goals/[id]` and `GET injuries/[id]`.
  - DELETE returns 204.
  - `POST sync` while a sync runs returns 409 `{error, code: "busy"}`. Today it returns a 409 with a success-shaped body.
  - Real actions keep their verb URLs because they are not state changes: `generate`, `generate/cancel`, `chat`, `stop`, `review`, `build`, `preview`, `suggest`, `season`, `ai/test`, `login`, `logout`.
- **Missing reads:**
  - `GET /api/activities/[id]` returns the detail DTO: today's `buildStats` tiles, zones, laps-to-splits, note, padel score, insight state and similar ids.
  - `GET /api/compare?ids=` returns `CompareItem[]`.
  - Move the logic out of `status/route.ts` into `lib/status.ts` and out of `health/day/route.ts` into `garmin/day.ts`, so each handler only parses, calls and responds.
- **Tests:** add one route test per changed endpoint (pattern: `app/api/backup/route.test.ts`), including Review Focus items 3 and 4. They must cover `/api/activities/abc/note` returning 404 JSON, and a handler that throws returning 500 JSON.

### T3. Frontend data layer (`chore/refactor-t3-query-layer`)

- Keep one fetcher, `fetchJson` in `src/lib/api.ts`. Delete `sendJson`, and remove the raw `fetch` in `annotations.tsx:17`.
- One hook file per resource in `src/hooks/`: `use-activities`, `use-plans`, `use-goals`, `use-injuries`, `use-proposals`, `use-health`, `use-coach`, `use-settings`, `use-sync`, `use-ai`, `use-backup`. Each exports a `queryOptions` factory with its keys (the official pattern: https://tanstack.com/query/latest/docs/framework/react/reference/functions/queryOptions) and the mutation hooks with their invalidations. `use-data.ts` and `use-planning.ts` go away. Components stop defining query keys; `SYNC_QUERY_KEY`, `THREADS_KEY`, `PROPOSALS_KEY` and `BACKUPS_KEY` move into the hook files.
- In `providers.tsx`, add `new MutationCache({ onError })` to show the toast with `ApiError.hint` as its description. Remove the 22 per-mutation `onError` copies. A mutation that handles its own error sets `meta: { toast: false }`.
- Verify with `npm run check` and `grep -rn "useQuery\|useMutation" src/app src/components`, which should only find hook calls, never inline `queryFn`. Click through every page with `run-prod-copy`.

### T4. Thin server pages and an enforced boundary (`chore/refactor-t4-thin-pages`)

- `activities/[id]/page.tsx`, `compare/page.tsx` and `coach/[id]/page.tsx` become `await params`, then `<XView id=… />`. The views read through the T3 hooks from the T2 endpoints. `sections.tsx` stops calling `lapsToSplits`, which comes from the DTO instead. Each page gets a loading skeleton.
- Add `@typescript-eslint/no-restricted-imports` in `eslint.config.mjs` for `src/app/(app)/**`, `src/components/**` and `src/hooks/**`. It forbids `@/lib/db*`, `@/lib/queries/*`, `@/lib/sync/*`, `@/lib/jobs/*`, `@/lib/garmin/*`, `@/lib/backup`, `@/lib/auth`, and `@/lib/ai/*` except `languages`, `client-errors` and `tool-labels`. It covers type imports too, because types now come from `lib/contract`. `server-only` is not a dependency, and the built-in lint rule enforces the boundary without it.
- Verify: `npm run lint` passes. Then add a forbidden import to any component and confirm lint fails on it.

### T5. Whole-dataset computations move to the server (`chore/refactor-t5-server-metrics`)

- **Rule:** anything that reads more than one activity, or needs server data (zones, fitness), arrives as ready numbers. Per-activity stream shaping and formatting stay in the browser: `routePoints`, `recordedMetrics`, `readoutAt`, `computeSplits` (when the user picks the split length), `describeSteps`, `periodStart`, and the formatters.
- **New or extended endpoints:**
  - `GET /api/training/load?from&to` (`trainingLoadSeries`, `volumeByPeriod`, `workoutFrequency`).
  - `GET /api/activities/best-efforts?from` (`effortSeries`, `personalBests`).
  - `GET /api/training/week-totals`.
  - `GET /api/activities?sport&from&to&q`, server-side filtering through `searchActivities` (`queries/activities.ts:67`); no pagination yet.
  - `GET /api/activities/[id]/similar`.
  - `POST /api/workouts/preview`, which returns the expanded steps with the server's zones and replaces `workout-dialog.tsx:192-207`.
  - `isGenerating` (`use-planning.ts:17-23`) becomes a field of the planning DTO.
- **Callers to update:** `charts.tsx`, `best-efforts-card.tsx`, `workout-frequency.tsx`, `dashboard/widgets.tsx`, `trends-view.tsx`, `compare-view.tsx`, `workout-dialog.tsx`, `activities-explorer.tsx`. Delete the explorer's local UTC `rangeStart`.
- **Tests:** unit tests for the new query functions on `createDb(":memory:")`. Review Focus item 5: a range for `today = "2026-03-01"` with a 7-day window starts on `"2026-02-23"`, whatever the process TZ.

### T6. Forms with react-hook-form (optional, `chore/refactor-t6-forms`)

- `npm i react-hook-form @hookform/resolvers`. Add the shadcn form/field component with `npx shadcn add`.
- Convert one form per commit, each using its contract schema with `zodResolver`. Field errors appear under the field instead of only disabling the button. The order: `goal-dialog`, `injury-card` (injury and pain dialogs, which drop the hand-written copy of the `painInput` refine), `workout-dialog`, `new-plan-view`, `build-plan-form`, `annotations` (note, padel), `fitness-card` (VDOT 25 to 85 from `settings-schema`).
- Verify each form with `run-prod-copy`: save valid input, then check that an invalid field shows its message.

## Later (the backend step, not part of this plan)

- Mount the routes on Hono (`@hono/node-server` standalone, `hono/vercel` inside Next while migrating), with `@hono/zod-validator` replacing `readBody`/`readQuery`, and `HTTPException` plus `app.onError` replacing `route()`.
- Generate an OpenAPI spec from `lib/contract`, with a typed client (`hono/client` or `openapi-fetch`, already a dependency).
- Move the scheduler, the AI job runner and `inflight` (today `globalThis` maps) into the backend process. `cancelAiJob` and coach `stop` then work across processes.
- Push progress with SSE instead of polling every 1.5 to 4 s.

## Execution

Use subagent-driven development: one fresh implementer and one fresh reviewer per task. Tasks depend on each other's interfaces (1.2 to 1.3, T2 contract to T3 hooks to T4 pages), and a reviewer gate per task catches a wrong signature before the next task builds on it.

## Verification (end to end, after each tranche)

1. `npm run check` exits 0, and `npm run build` succeeds.
2. Use `run-prod-copy` and open every page: dashboard, activities, an activity, compare, trends, health, plan, coach, settings. Do a create, edit and delete on a goal and a workout. Start a sync and watch progress. Ask the coach one question.
3. Run the tranche's own grep checks: no `Response` in `src/lib` (T1), no inline `queryFn` in components (T3), lint boundary (T4).
