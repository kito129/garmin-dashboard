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
- No Server Actions, tRPC or OpenAPI generation in this work. They belong to the later backend step (see "Later").
- All work for this plan happens on the single branch `refactor`. The owner decided this on 2026-11-08, after the per-tranche branches `chore/refactor-t0…t3` started switching under the session. `refactor` holds T0 to T2 and goes on with T3 onwards, one commit per task. Do not create per-tranche branches. Check `git branch --show-current` returns `refactor` before every commit. The PR title uses the `refactor:` type, which `.github/workflows/pr-title.yml` allows. No worktrees.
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

### T2. One HTTP contract (`chore/refactor-t2-http-contract`) (done)

**Status: done 2026-11-08.** Commits: `79e170a` (2.1), `a3c1923` (2.2), `925bf34` (2.3), `55799f3` and `0c530e2` (2.4 plus a fix round), `b48bc25` (2.5), `eb3b1f0` (2.6), `187c689` (2.7) and `c47c6fc` (fixes from the final review). The suite has 584 tests and `npm run build` passes. Every task review and the final tranche review were clean.

On the prod copy:

- `PATCH` plan status answered 200, and a bad status answered 400.
- `PATCH` on a missing proposal answered 404.
- A goal went through create (`POST`), read (`GET`) and delete, and the `DELETE` answered 204 with no body.
- `GET /api/activities/[id]` answered 200, and an id of `abc` answered 404.
- `GET /api/compare` answered 200.
- The pages answered 200.

Not checked: `POST /api/sync` and `/api/status`, because both call Garmin.

One client-visible change the plan did not name: the Settings Sync button now shows a toast for errors that are not a 409. Before, those errors were silent.

Branch `chore/refactor-t2-http-contract`, cut from `chore/refactor-t1-lib-boundary`, which is stacked on T0. Afterwards every handler goes through one wrapper and returns one error shape. Every body and id is validated. Plain state changes use `PATCH`. Every page's data has an HTTP read. The remaining response types move in T4 together with the lint rule.

Helper names follow Hono (`HTTPException`, `onError`, `zValidator`), so the backend step can swap them mechanically. Since 2026-12-01 the backend step targets FastAPI instead (see "Later"), where `HTTPException` and exception handlers play the same roles.

#### Task 2.1: `route()` wrapper and one error shape

**Files:** Modify `src/app/api/_lib/http.ts` and `src/app/api/_lib/http.test.ts`.

**Interfaces:**

- Produces:
  - `type ApiErrorBody = { error: string; code?: string; hint?: string }`
  - `class HttpError extends Error { constructor(readonly status: number, message: string, readonly code?: string, readonly hint?: string) }`
  - `route<C>(handler: (request: Request, ctx: C) => Promise<Response> | Response): (request: Request, ctx: C) => Promise<Response>`. It returns the handler's response. A thrown `HttpError` becomes `Response.json({ error, code, hint }, { status })`. A thrown `AiUnavailableError` goes through `aiErrorResponse`. Anything else becomes a 500 `{ error: "Internal error" }` and is logged with `console.error("[api]", request.method, url.pathname, e)`.
  - `readQuery<S extends z.ZodType>(request: Request, schema: S): z.infer<S>`. It parses `Object.fromEntries(new URL(request.url).searchParams)` and throws `HttpError(400, "<path>: <message>")` with the same wording as `readBody`.
  - `requireId(ctx: { params: Promise<{ id: string }> }): Promise<number>`. It throws `HttpError(404, "Not found")` when the id is not a positive integer.
- Keeps: `readBody`, `badRequest`, `notFound`, `busy`, `routeId`, `download` and `aiErrorResponse`, all unchanged.

- [x] **Step 1: Write the failing tests** in `http.test.ts`:
  - `"route turns an HttpError into its JSON body and status"`: `throw new HttpError(409, "Busy", "busy")` gives status 409 and the body `{ error: "Busy", code: "busy" }`.
  - `"route turns an unexpected throw into a JSON 500"`: `throw new Error("boom")` gives status 500, the body `{ error: "Internal error" }`, and a JSON `content-type`. Review Focus 4.
  - `"route maps AiUnavailableError busy to 409"`.
  - `"readQuery throws a 400 HttpError naming the field"`: `?days=x` against `z.object({ days: z.coerce.number().int() })`.
  - `"requireId throws 404 for abc"`.
- [x] **Step 2:** Run `npx vitest run src/app/api/_lib`. Expected: FAIL.
- [x] **Step 3:** Implement the code above.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0.
- [x] **Step 5:** Commit with the message "Add a route wrapper with one JSON error shape".

#### Task 2.2: Wrap every handler and validate every input

**Files:** Modify every `src/app/api/**/route.ts`. Create `src/app/api/activities/[id]/note/route.test.ts`.

**Interfaces:**

- Consumes: `route`, `HttpError`, `readQuery`, `requireId` (Task 2.1).
- Each exported handler becomes `export const GET = route(async (request, ctx) => …)`.
- Handlers that build an error response inline throw `HttpError` instead. The status codes and messages stay as they are today, except for the changes listed in Task 2.4.
- `requireId` replaces the numeric-id parsing:
  - `routeId` in goals, injuries, plans, proposals and workouts;
  - the raw `Number(...)` in `activities/[id]/insight`, `note` and `padel`.
- Bodies parsed by hand get an inline zod schema with `readBody`. Task 2.3 moves these schemas. The field names come from today's handlers and their client payloads; keep the old coercions.
  - `note` PUT: `z.object({ text: z.string() })`. The `MAX_NOTE_LENGTH` check stays a 413 (T6.6 later moved it into `noteInput`, so an over-long note now answers 400 with the contract message), and the response stays `{ text: text.trim() || null }`.
  - `padel` PUT: `z.object({ sets: z.array(z.object({ us: z.coerce.number(), them: z.coerce.number(), superTiebreak: z.boolean().optional() })), partner: z.unknown().optional(), opponents: z.unknown().optional() })`.
    - The handler keeps its `name()` trimming and its racket-sport 400.
    - It keeps dropping `superTiebreak` unless it is `true`.
    - `validateMatch` keeps its `{ error, errors }` 400.
    - The client sends `{ sets, partner, opponents }` (`annotations.tsx:141`).
  - `coach` POST: `z.object({ context: z.object({ activityId: z.number().int() }).optional() })`. A missing or empty body is `{}`, so a missing body must still start a thread. The client sends this from `use-start-conversation.ts:15`.
  - `coach/[id]` PATCH: `z.object({ title: z.string() })`.
  - `sync` POST: `z.object({ full: z.boolean().optional() })`. A missing body is `{}`.
- Wrapping changes the handler arity. Update `src/app/api/backup/route.test.ts` to call `GET(new Request("http://x/api/backup"), {} as never)` and the same for `POST`.
- Query params on routes that read dates go through `readQuery`, with `DATE_RE` from `@/lib/dates`.
- `login` and `logout` stay outside `route()`, because they answer with redirects to form posts.

- [x] **Step 1: Write the characterization tests** in `note/route.test.ts`, using `vi.stubEnv("DATA_DIR", tmp)` as in `backup/route.test.ts`:
  - `"PUT /api/activities/abc/note answers 404 JSON"`. Review Focus 3.
  - `"PUT with a non-string text answers 400 JSON"`.
  - `"PUT trims the saved note"`.
- [x] **Step 2:** Run `npx vitest run src/app/api/activities`. Expected: PASS before the change. Today's handler already answers 404 (`activityExists(NaN)` is false) and 400. These tests pin that behaviour so the wrapper cannot change it.
- [x] **Step 3:** Wrap all handlers and add the schemas.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0.
  - `grep -rLn "route(" src/app/api --include=route.ts` should list only `login/route.ts` and `logout/route.ts`.
  - `grep -rn "Number((await" src/app/api` should give no output.
- [x] **Step 5:** Commit with the message "Wrap every route handler and validate ids and bodies".

#### Task 2.3: Contract folder for request schemas and row-backed types

**Files:**

- Create:
  - `src/lib/contract/plans.ts`: from `training/plan-schemas.ts`, plus the inline schemas of `plans/route.ts`, `plans/[id]/generate`, `review` and `season`.
  - `src/lib/contract/build.ts`: from `training/build-schemas.ts`.
  - `src/lib/contract/injuries.ts`: from `training/injury-schemas.ts`.
  - `src/lib/contract/settings.ts`: from `settings-schema.ts`.
  - `src/lib/contract/coach.ts`: `incomingMessage` from `ai/chat.ts`, plus the Task 2.2 coach schemas.
  - `src/lib/contract/activities.ts`: the note and padel schemas.
  - `src/lib/contract/sync.ts`.
  - `src/lib/contract/index.ts`: none. Import files directly.
- Delete the four old schema files. Update their roughly 35 importers.

**Interfaces:**

- The schema names stay the same: `goalInput`, `goalPatch`, `planInput`, `planPatch`, `workoutInput`, `workoutPatch`, `planInputs`, `fixedSession`, `buildInput`, `buildRequest`, `injuryInput`, `injuryPatch`, `painInput`, `isSettingKey`, `parseSetting`, `incomingMessage`.
- `lib/contract/*` imports nothing impure. It never imports `db`, `queries`, `sync`, `jobs` or `garmin`. It may import pure modules (`@/lib/dates`, `training/*`, `metrics/*`, `ai/languages`), because today's schemas and row types already use their constants and types (for example `settings-schema.ts` imports `ai/languages`).
- Explicit response types, written as plain TS object types with the same fields as the Drizzle rows:
  - in `contract/plans.ts`: `Goal`, `Plan`, `PlannedWorkout`, `Proposal`;
  - in `contract/injuries.ts`: `Injury`, `PainLog`.
- `queries/plans.ts`, `queries/injuries.ts` and `queries/proposals.ts` re-export these types instead of the `$inferSelect` aliases. `tsc` catches a field that the contract has and the row lacks. It does not catch a new DB column, which must be added to the contract by hand.
- Client files change their type imports for these six types to `@/lib/contract/*`.

- [x] **Step 1:** Create the contract files by moving the code. Run `npx vitest run` for the existing schema tests, which also move (`plan-schemas.test.ts` becomes `contract/plans.test.ts`, and so on). Expected: PASS with no edits to test bodies, only to import paths.
- [x] **Step 2:** Add the six explicit types. Then:
  - `grep -rn "\$inferSelect" src/lib/queries` should list only internal uses, with none exported.
  - `grep -rnE 'from "(@/lib/|\.\./)(db|queries|sync|jobs|garmin)' src/lib/contract` should give no output.
- [x] **Step 3:** Run `npm run check`. Expected: exit 0.
- [x] **Step 4:** Commit with the message "Move request schemas and row-backed types into lib/contract".

#### Task 2.4: CRUD for plain state changes, 204 deletes, and busy sync

**Files:**

- Modify:
  - `src/app/api/plans/[id]/route.ts`
  - `src/app/api/proposals/[id]/route.ts`
  - `src/app/api/goals/[id]/route.ts`, adding `GET`
  - `src/app/api/injuries/[id]/route.ts`, adding `GET`
  - every `DELETE`
  - `src/app/api/sync/route.ts`
  - `src/lib/contract/plans.ts`, extending `planPatch`, and a new `proposalPatch`
  - `src/lib/api.ts`, where `ApiError` gains `readonly code?: string`
  - `src/app/(app)/plan/plan-view.tsx:42-57`
  - `src/components/plan/proposal-card.tsx:39,51`
  - `src/components/sync-status.tsx:34`
  - `src/app/(app)/settings/settings-view.tsx:99`
- Delete: `plans/[id]/activate`, `plans/[id]/archive`, `proposals/[id]/apply`, `proposals/[id]/dismiss`.
- Create: `src/app/api/plans/[id]/route.test.ts`, `src/app/api/sync/route.test.ts`.

**Interfaces:**

- `planPatch` gains `status: z.enum(["active", "archived"]).optional()`.
  - `"active"` calls `activatePlan(id)`.
  - `"archived"` calls `archivePlan(id)`.
  - The other fields keep today's behaviour.
- `proposalPatch = z.object({ status: z.enum(["applied", "dismissed"]) })`.
  - `"applied"` returns `applyProposal`'s result.
  - `"dismissed"` returns `{ dismissed: id }`.
  - The 409 rules of today's apply and dismiss routes are kept and thrown as `HttpError(409, …)`.
- Every `DELETE` returns `new Response(null, { status: 204 })`.
  - `fetchJson` already reads an empty body as `null`, and `annotations.tsx:23` already falls back to `{}`. No other DELETE caller reads the body, and the insight DELETE has no client caller.
  - The exception is `sendJson`, which the dashboard-layout reset uses (`dashboard-view.tsx:150`). It calls `res.json()` with no catch, so it must change to `res.json().catch(() => null)`. Without that, resetting the layout shows an error toast.
- `POST /api/sync` behaves as follows:
  - When a sync starts, it answers 202 with today's status body, which keeps `started: true` (`settings-view.tsx` reads `started`).
  - When a sync is already running, it throws `HttpError(409, "A sync is already running", "busy")`.
- `fetchJson` passes `body.code` into the new `ApiError.code`.
- The two sync callers move from `sendJson` to `fetchJson`. On `ApiError` with `code === "busy"`, they call `toast.info("A sync is already running")` instead of the error toast. `sendJson` keeps only its dashboard-layout use until T3 deletes it.

- [x] **Step 1: Write the failing tests:**
  - `plans/[id]/route.test.ts`:
    - `"PATCH status active activates the plan and archives the previous one"`: two plans on a temp `DATA_DIR`; afterwards `getPlan(a).status === "active"` and `getPlan(b).status === "archived"`.
    - `"DELETE answers 204 with no body"`.
  - `sync/route.test.ts`:
    - `"POST while a sync holds the lock answers 409 busy"`. Take the lease with `acquireLease(getDb(), "sync_lock", "other", {}, 60_000)` first. Expect `{ error: "A sync is already running", code: "busy" }`.
- [x] **Step 2:** Run `npx vitest run src/app/api`. Expected: FAIL.
- [x] **Step 3:** Implement the routes, then update the four client callers.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0. Then:
  - `grep -rn "/activate\|/archive\|/apply\|/dismiss" src` should give no output.
  - `plan-view.tsx` builds the URL as `/api/plans/${id}/${action}`, which that grep cannot see. Read it and check that activate and archive now send `PATCH /api/plans/${id}` with `{ status }`.
- [x] **Step 5:** Commit with the message "Use PATCH for plan and proposal status, 204 for deletes, 409 busy for sync".

#### Task 2.5: `GET /api/activities/[id]`

**Files:**

- Create: `src/lib/queries/activity-view.ts`, `src/lib/queries/activity-view.test.ts`, `src/app/api/activities/[id]/route.ts`.
- Add `ActivityView` to `src/lib/contract/activities.ts`.
- Modify `src/app/(app)/activities/[id]/page.tsx`, which calls `activityView` instead of building the data.

**Interfaces:**

- Produces: `activityView(id: number, db: Db = getDb()): ActivityView | null`.
- `ActivityView = { activity: ActivityDetail["activity"]; stats: Stat[]; hrZones: Zone[] | null; powerZones: Zone[] | null; bestEfforts: { label: string; seconds: number; meters: number }[]; laps: …; streams: …; description: string | null; note: string | null; padel: PadelMatch | null; insight: InsightState; similarIds: number[] }`.
  - Each field type is the one the page passes to its components today. Copy them from the page.
- The function holds the code that is in the page today:
  - `buildStats`, `BEST_EFFORTS` and `label` move from the page;
  - `findSimilar` and `activityInsightState`;
  - `getNote` and `getPadel`.
- `GET` returns it, or 404 through `requireId` and `HttpError`.
- The page renders from `activityView(id)`. It stays a server component until T4.

- [x] **Step 1: Write the failing tests** in `activity-view.test.ts`, on `createDb(":memory:")` with one running activity inserted:
  - `"activityView returns null for an unknown id"`.
  - `"activityView lists Distance and Moving time stats and running best efforts"`.
- [x] **Step 2:** Run `npx vitest run src/lib/queries/activity-view.test.ts`. Expected: FAIL.
- [x] **Step 3:** Move the code and add the route. Update the page.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0. Then `grep -n "listActivities\|getNote\|getPadel\|activityInsightState" 'src/app/(app)/activities/[id]/page.tsx'` should give no output.
- [x] **Step 5:** Commit with the message "Serve the activity page data from GET /api/activities/[id]".

#### Task 2.6: `GET /api/compare`, and thin status and health-day routes

**Files:**

- Create:
  - `src/lib/queries/compare.ts`, `src/lib/queries/compare.test.ts`
  - `src/app/api/compare/route.ts`
  - `src/lib/status.ts`
  - `src/lib/garmin/day.ts`
- Move `CompareItem` from `compare-view.tsx` to `src/lib/contract/activities.ts`.
- Modify `src/app/(app)/compare/page.tsx`, `src/app/api/status/route.ts` and `src/app/api/health/day/route.ts`.

**Interfaces:**

- `compareView(ids: number[], db: Db = getDb()): { sport: Sport; splitEvery: number; items: CompareItem[] } | null`.
  - It holds the code in `compare/page.tsx:17-63` today.
  - It returns `null` when no id resolves.
- `GET /api/compare?ids=1,2` uses `readQuery` with `ids` parsed by `parseIds`. It answers 404 when the result is null.
- `appStatus(db?: Db): Promise<StatusBody>`, with today's `status/route.ts` body unchanged. `StatusBody` goes to the contract.
- `dayDetail(date: string): Promise<DayDetail>`, with today's mapping from `health/day/route.ts:16-21`. `GarminApiError` keeps passing through its status.

- [x] **Step 1: Write the failing tests** in `compare.test.ts`:
  - `"compareView uses the first activity's sport and 1000 m splits for running"`.
  - `"compareView returns null when no id exists"`.
- [x] **Step 2:** Run `npx vitest run src/lib/queries/compare.test.ts`. Expected: FAIL.
- [x] **Step 3:** Move the code and add the route. The two routes become parse, call and respond.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0.
  - `wc -l src/app/api/status/route.ts src/app/api/health/day/route.ts` should report under 20 lines each.
  - Do not call `/api/status` against real Garmin.
- [x] **Step 5:** Commit with the message "Serve compare from GET /api/compare and thin the status and day routes".

#### Task 2.7: Release the coach thread when a reply fails to start

**Files:** Modify `src/lib/ai/chat.ts:50-97` and `src/lib/ai/chat.test.ts`.

**Interfaces:** `streamCoachReply` keeps its signature. A throw between `beginRun` and the hand-off to `saveAnswer(...).finally(endRun)` calls `endRun(key, controller)` and rethrows.

- [x] **Step 1: Write the failing test** `"a failure before streaming releases the thread so the next message is not busy"`. Do not `vi.spyOn` an ESM export from `ai`: it does not work. Instead, close the DB with `db.$client.close()` so `saveMessages` throws after `beginRun`, and expect the first call to reject. Then call again for the same thread id on a fresh DB, and assert that the call does not reject with `code: "busy"`.
- [x] **Step 2:** Run `npx vitest run src/lib/ai/chat.test.ts`. Expected: FAIL, because the second call is busy.
- [x] **Step 3:** Wrap that section in `try { … } catch (e) { endRun(key, controller); throw e; }`.
- [x] **Step 4:** Run `npm run check`. Expected: exit 0.
- [x] **Step 5:** Commit with the message "Release the coach thread when a reply fails before streaming".

#### T2 tranche-end check

On the prod copy, use curl to exercise `PATCH /api/plans/[id]` `{ status }`, `PATCH /api/proposals/[id]` `{ status }`, a goal `DELETE` (expect 204), `GET /api/activities/[id]` and `GET /api/compare?ids=`. Never `POST /api/sync`: `SYNC_INTERVAL_MINUTES=0` only stops the scheduler, so a manual POST still starts a real sync and asks Garmin for a token.

### T3. Frontend data layer (branch `refactor`) (done)

**Status: done 2026-11-09.** Commits:

- `1a3eeae` (3.1)
- `60b1ada` and `7d717c2` (3.2, plus a fix)
- `8c40a82` (3.3)
- `a94fdb1` (3.4)
- `40bf6ee` and `32a9ef7` (3.5, plus a fix)
- `df2b811` (cleanups from the final review)

Afterwards:

- No component under `src/app` or `src/components` holds a `queryFn` or a `mutationFn`.
- `fetchJson` is the only fetcher.
- One `MutationCache` error toast replaces the old per-mutation toasts. Five handlers keep their own text with `meta: { toast: false }`.
- Thread delete, goal delete, VDOT reset and proposal dismiss used to fail silently. They now show the toast.

The suite has 595 tests and `npm run build` passes. Every task review and the final tranche review were clean.

On the prod copy all 11 pages answered 200, but that runs none of the hooks: the client behaviour is unverified until the owner clicks through the mutations below.

Branch `refactor`. At the start, 25 files under `src/app` and `src/components` held 41 inline `useQuery` and `useMutation` calls and 27 `onError` handlers. Query keys were defined in components, and `annotations.tsx` used a raw `fetch` and `sendJson`.

Afterwards, every request goes through `fetchJson`. Every query and mutation lives in one hook file per resource under `src/hooks/`. A `MutationCache` shows the default error toast.

**Conventions for every hook file.** These follow the official `queryOptions` pattern: https://tanstack.com/query/latest/docs/framework/react/reference/functions/queryOptions.

- `export const xKeys = { all: ["x"] as const, … }`. Keys are hierarchical, so invalidating `xKeys.all` refreshes everything for that resource.
- `export const xQuery = (args) => queryOptions({ queryKey: xKeys.…, queryFn: () => fetchJson<T>(url) })`. `T` comes from `lib/contract` or the type the component uses today.
- Components call `useQuery(xQuery(args))`. The existing named hooks (`useActivities`, `usePlanning` and the others) stay as one-line wrappers, so their callers do not change.
- Mutation hooks do only cache work in their `onSuccess`: invalidations and `setQueryData`. UI effects stay in the component and are passed per call with `mutation.mutate(vars, { onSuccess, onError })`. UI effects include closing a dialog, resetting a form, `router.push`, and success toasts that use component values.
- Name each mutation hook after what its `mutationFn` does. Derive the list from `grep mutationFn` in each file and map it one to one. Do not invent or drop a mutation.
- Error toasts are handled once, in Task 3.1. Tasks 3.2 to 3.5 only move code and must not add `onError` handlers that only show a toast.
- Keep the stale times and refetch intervals that exist today, including the 1.5 s, 3 s and 4 s polling.

#### Task 3.1: One fetcher and a global error toast

**Files:**

- Modify `src/lib/api.ts` and `src/components/providers.tsx`.
- Create `src/lib/api.test.ts`.
- Modify `src/app/(app)/activities/[id]/annotations.tsx`, which drops its raw `fetch`, and `src/app/(app)/dashboard-view.tsx`, which drops `sendJson`.

**Interfaces:**

- `fetchJson` stays as it is, and `sendJson` is deleted.
- `errorToast(error: unknown): { message: string; description?: string }` maps an error to toast text.
  - For an `ApiError`: `message` is `error.message` and `description` is `error.hint`.
  - For an `Error`: `message` is `error.message`.
  - For anything else: `"Something went wrong"`.
- `providers.tsx` builds the `QueryClient` with `new MutationCache({ onError: (error, _vars, _ctx, mutation) => { if (mutation.meta?.toast === false) return; const t = errorToast(error); toast.error(t.message, { description: t.description }); } })`. The existing query defaults are unchanged.
- Add a module augmentation `declare module "@tanstack/react-query" { interface Register { mutationMeta: { toast?: boolean } } }` in `src/lib/api.ts`.
- `annotations.tsx` uses `fetchJson`. The padel 400 also returns `{ error, errors }`. To keep the per-set messages, `fetchJson` uses `body.errors.join(" · ")` when `Array.isArray(body?.errors) && body.errors.length`. Otherwise it uses `body?.error ?? "<url> → <status>"`.
- The `onError` sweep across all files happens in this task, so no commit shows two toasts. This list was taken from the code on 2026-11-08:
  - **Delete the 22 `onError` handlers that only show `toast.error(e.message)`, with or without the hint:**
    - `backup-card.tsx:28`
    - `ai-card.tsx:59` (the AI test)
    - `plan-view.tsx:59`
    - `new-plan-view.tsx:56`
    - `build-plan-form.tsx:210,223`
    - `generation-banner.tsx:42`
    - `workout-dialog.tsx:244,253,262,282`
    - `goal-comparison.tsx:29`
    - `injury-card.tsx:118,126,250`
    - `fitness-card.tsx:61`
    - `week-view.tsx:153`
    - `goal-dialog.tsx:109`
    - `season-dialog.tsx:46`
    - `week-review.tsx:32`
    - `proposal-card.tsx:49`
  - **Keep these and add `meta: { toast: false }`:**
    - `dashboard-view.tsx:156` ("Could not save the dashboard: …")
    - `ai-card.tsx:54` ("Could not save: …")
    - `use-start-conversation.ts:19` ("Could not start a conversation: …")
    - the busy branches in `sync-status.tsx:36` and `settings-view.tsx:105`
  - **New toasts.** These mutations have no `onError` today and fail silently. The global toast now covers them, which is a deliberate change visible to the user:
    - deleting a coach thread (`coach-view.tsx`)
    - deleting a goal (`goal-dialog.tsx`)
    - resetting the VDOT (`fitness-card.tsx`)
    - dismissing a proposal (`proposal-card.tsx`)
  - **Not affected:** `coach-card.tsx` uses `useCompletion`, not TanStack. No mutation shows its error inline, and none uses `mutateAsync`.

- [x] **Step 1: Write the failing tests** in `api.test.ts`, stubbing `globalThis.fetch` with `vi.stubGlobal`:
  - `"fetchJson returns null for a 204"`.
  - `"fetchJson throws ApiError with status, code and hint"`: a 409 with body `{ error: "Busy", code: "busy", hint: "h" }`.
  - `"fetchJson joins an errors array into the message"`: a 400 with `{ error: "Invalid score", errors: ["a", "b"] }` gives the message `"a · b"`.
  - `"errorToast uses the hint as description"`.
- [x] **Step 2:** Run `npx vitest run src/lib/api.test.ts`. Expected: FAIL.
- [x] **Step 3:** Implement the code above and update the two callers.
- [x] **Step 4:** Run `npm run check` and `npm run build`. Expected: both exit 0. Then:
  - `grep -rn "sendJson\|[^a-zA-Z]fetch(" src/app src/components src/hooks` should give no output.
  - `grep -rn "onError" src/app src/components src/hooks` should list only the five kept handlers, plus `coach-card.tsx`.
- [x] **Step 5:** Commit with the message "Use one fetcher and a global mutation error toast".

#### Task 3.2: Hooks for activities, health, fitness, settings, sync, status, backup and AI

**Files:**

- Create:
  - `src/hooks/use-activities.ts`
  - `src/hooks/use-health.ts`
  - `src/hooks/use-settings.ts`, covering settings, status and backup
  - `src/hooks/use-sync.ts`
  - `src/hooks/use-ai.ts`
  - `src/hooks/use-fitness.ts`
  - `src/hooks/query-keys.test.ts`
- Delete `src/hooks/use-data.ts` after moving its hooks.
- Modify the components that hold these queries and mutations today:
  - `activities-explorer.tsx`, `trends-view.tsx`, `compare-picker.tsx`, `annotations.tsx` (its invalidation)
  - `health-view.tsx`, `health-heart.tsx`
  - `settings-view.tsx`, `backup-card.tsx`, `ai-card.tsx`
  - `sync-status.tsx`, `dashboard-view.tsx`
  - `fitness-card.tsx`
- `SYNC_QUERY_KEY` and `BACKUPS_KEY` move into the hook files. Their importers use `syncKeys.all` and `backupKeys.all`, and the old exports are deleted.

**Interfaces:**

- `activityKeys`, `activitiesQuery()`, and `useActivities()`, which keeps its signature.
- `healthKeys`, `healthQuery(days)`, `healthDayQuery(date)`, and `useHealth(days)`, which keeps its signature.
- `fitnessKeys`, `fitnessQuery()`, `useFitness()`, `useSetVdot()`, `useClearVdot()`.
- `settingKeys`, `settingQuery(key)`, `useSaveSetting(key)`, `useClearSetting(key)`. The dashboard layout uses the last two.
- `statusQuery()`.
- `backupKeys`, `backupsQuery()`, `useCreateBackup()`.
- `syncKeys`, `syncQuery()` with today's polling, `useStartSync()`. The busy branch is kept.
- `aiKeys`, `aiStatusQuery()`, and `useAiStatus()` (kept). Also `useAiTest()`, plus the `ai-card` setting mutations through `useSaveSetting`.

- [x] **Step 1: Write the failing tests** in `query-keys.test.ts`:
  - `"activitiesQuery uses the activities key and /api/activities"`: assert `activitiesQuery().queryKey` equals `["activities"]`.
  - `"healthQuery keys start with the health root"`: `healthQuery(90).queryKey[0] === healthKeys.all[0]`.
  - `"syncQuery polls every 1500 ms while running and 60 s otherwise"`. Call the factory's `refetchInterval` with fake query states and expect `1500` and `60000`, the values used today.
- [x] **Step 2:** Run `npx vitest run src/hooks/query-keys.test.ts`. Expected: FAIL.
- [x] **Step 3:** Create the hook files and move each listed component to them. Delete the `onError` handlers that only show a toast.
- [x] **Step 4:** Run `npm run check` and `npm run build`. Expected: both exit 0. Then `grep -n "queryFn:\|mutationFn:" <the listed component files>` should give no output.
- [x] **Step 5:** Commit with the message "Move activity, health, settings, sync and AI queries into hooks".

#### Task 3.3: Hooks for plans and workouts

**Files:**

- Create `src/hooks/use-plans.ts`, which absorbs `use-planning.ts` (then deleted), and `src/hooks/use-workouts.ts`.
- Extend `src/hooks/query-keys.test.ts`.
- Modify `plan-view.tsx`, `new-plan-view.tsx`, `build-plan-form.tsx`, `week-view.tsx`, `week-review.tsx`, `workout-dialog.tsx`, `season-dialog.tsx`, `generation-banner.tsx` and `projection-chart.tsx`.
- `PLAN_PROJECTION_KEY` moves into `use-plans.ts`.

**Interfaces:**

- `usePlanning`, `usePlanWeek`, `usePlanSummary` and `useRefreshPlanning` keep their signatures and their keys. `useRefreshPlanning` keeps invalidating the same keys.
- Create one mutation hook per `mutationFn` in these files, one to one (see the conventions). Each hook keeps the invalidations its component does today. Dialog closing, navigation and success toasts stay in the components.

- [x] **Step 1: Write the failing tests** in `query-keys.test.ts`:
  - `"planWeekQuery key is plan-week, planId, weekStart"`, the shape used today.
  - `"planningQuery polls every 4 s while a plan is generating"`.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Create the files and move the components.
- [x] **Step 4:** Run `npm run check` and `npm run build`. Expected: both exit 0. Then `grep -n "queryFn:\|mutationFn:" <the listed files>` should give no output.
- [x] **Step 5:** Commit with the message "Move plan and workout queries into hooks".

#### Task 3.4: Hooks for goals, injuries and proposals

**Files:**

- Create `src/hooks/use-goals.ts`, `src/hooks/use-injuries.ts` and `src/hooks/use-proposals.ts`.
- Modify `goal-dialog.tsx`, `goal-comparison.tsx`, `injury-card.tsx` and `proposal-card.tsx`.
- `PROPOSALS_KEY` moves into `use-proposals.ts`.
- `useGoalComparison` and `useInjuries` move out of `use-plans.ts` and keep their signatures and keys.

**Interfaces:** Create one mutation hook per `mutationFn` in these files, one to one. They keep their invalidations, including any call to `useRefreshPlanning`.

- [x] **Step 1:** Add `"proposalsQuery keys start with proposals"` to `query-keys.test.ts`, and see it fail.
- [x] **Step 2:** Create the files and move the components.
- [x] **Step 3:** Run `npm run check` and `npm run build`. Expected: both exit 0. Then `grep -rn "queryFn:\|mutationFn:" src/components/plan 'src/app/(app)/plan'` should give no output.
- [x] **Step 4:** Commit with the message "Move goal, injury and proposal queries into hooks".

#### Task 3.5: Hooks for the coach

**Files:**

- Create `src/hooks/use-coach.ts`, which absorbs `use-start-conversation.ts` (then deleted).
- Modify `coach-view.tsx` and `chat-view.tsx`.
- `THREADS_KEY` moves into the hook file.

**Interfaces:**

- `coachKeys`, `threadsQuery()`, `useStartConversation()` (same behaviour), `useRenameThread()`, `useDeleteThread()`.
- The `useChat` transport and `useCompletion` stay in their components, because they are streaming and not TanStack queries.

- [x] **Step 1:** Add `"threadsQuery uses the coach-threads key"` to `query-keys.test.ts`, and see it fail.
- [x] **Step 2:** Create the file and move both views.
- [x] **Step 3:** Run `npm run check` and `npm run build`. Expected: both exit 0. Then `grep -rn "queryFn:\|mutationFn:" src/app src/components` should give no output.
- [x] **Step 4:** Commit with the message "Move coach queries into hooks".

#### T3 tranche-end check

The pages render on the client, so a curl that answers 200 runs none of these hooks. Typecheck and build are the real gates for T3. On the prod copy, every page must answer 200 with no server errors. The owner then clicks through the mutations, because there is no component test setup:

- create, edit and delete a goal;
- skip a workout;
- dismiss a proposal;
- save a note and a padel score;
- save the dashboard layout, then reset it.

Do not press Sync on the copy: it would start a real sync against Garmin.

### T4. Thin pages and an enforced boundary (branch `refactor`) (done)

**Status: done 2026-11-18.** Commits:

- `abd1203` (4.1)
- `8eb3215` (4.2)
- `64bacd7` (4.3)
- `a818ce8` (4.4)
- `4bef52e` (4.5)
- `d6ede7e` (4.6)
- `68714ec` (fixes from the final review)
- `e0ac647`, the owner-requested Dependabot lockfile bump cherry-picked from `main`

Afterwards:

- No file under `src/app/(app)`, `src/components` or `src/hooks` imports a server module, value or type. ESLint enforces that, plus `@/app/api/*`.
- `lib/contract` and the non-test `lib/training` import nothing server-side.
- The activity, compare and coach thread pages are client views over `GET /api/activities/[id]`, `/api/compare` and `/api/coach/[id]`.

The suite has 606 tests and `npm run build` passes. A Next.js security notice fails some builds and `next dev` starts at random. The owner handles Next upgrades in another branch, so retry when it happens. Every task review and the final tranche review were clean.

On the prod copy (snapshot of 2026-11-17, 215 activities):

- The three pages and their unknown-id cases answer 200.
- The APIs answer 200, or 404 for an unknown id.
- The activity JSON no longer carries `raw`, `syncedAt` or `fitError`.
- Threads with a context activity return it.

The owner still has to click through these flows, because the client hooks are unverified until then:

- note save, padel save and remove, and AI feedback refresh;
- compare add and remove;
- coach: reopen a thread within a minute, delete a thread, "Ask the coach" from an activity.

Detailed on 2026-11-17 from the T0–T3 ledger findings. Two Explore agents checked every finding against the code, and two Plan agents reviewed the draft (correctness, scope). Owner decisions: tab titles through `document.title`; the HttpError sweep deferred to the Hono step; hook tidying split between T6 and the ledger.

#### Findings folded into T4 (checked against `1958ba9` on 2026-11-17)

| Finding                                                                                                                                                                                                      | Decision                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `contract/activities.ts` type-imports `queries/activity-detail`, `queries/annotations` and `ai/feedback`. About 45 client type imports come from `lib/queries`, `lib/sync` and `lib/ai`.                     | Tasks 4.1 and 4.2                                            |
| `SyncStatus` exists three times. `Status` in `use-settings.ts:53` has non-null health dates.                                                                                                                 | Task 4.2                                                     |
| `ActivityView.activity` sends `raw`, `syncedAt` and `fitError`. `compareView` has an inline return type.                                                                                                     | Tasks 4.1 and 4.4                                            |
| The coach list key doubles as the thread key. `GET /api/coach/[id]` lacks the attached activity.                                                                                                             | Task 4.5                                                     |
| `router.refresh()` at `annotations.tsx:25` and `coach-card.tsx:25`. Padel remove has no catch.                                                                                                               | Task 4.3                                                     |
| No route tests for `GET /api/activities/[id]` or the `/api/compare` 404. The activity detail is read twice.                                                                                                  | Tasks 4.3 and 4.4                                            |
| About 87 `notFound`/`badRequest`/`busy`/`{ response }` sites in 35 route files                                                                                                                               | Deferred to the backend step (see "Later")                   |
| `unknown`/`object` payloads in `use-plans.ts:173,181` and `use-workouts.ts:9,18`                                                                                                                             | Moved to T6                                                  |
| `PROPOSALS_KEY`, goal and injury keys in `use-plans`, inline `useQuery` in `use-goals`/`use-injuries`, the `usePlanAction` spread, `useProposalStatus<unknown>`, loose `chat.test.ts:171`                    | Left in the ledger                                           |
| `route()` would turn Next `redirect()`/`notFound()` into a 500. projection/summary check the id before `today`. `contract/plans` ↔ `training/*` edge. Hooks with the toast off rely on a per-call `onError`. | Accepted (the rule for the last one is restated in Task 4.3) |

At the end of T4, nothing under `src/app/(app)`, `src/components` or `src/hooks` imports these server modules, either as a value or as a type:

- `lib/db`, `lib/queries`, `lib/sync`, `lib/jobs`, `lib/garmin`;
- `lib/backup`, `lib/auth`, `lib/status`, `lib/env`;
- `lib/ai`, except `languages`, `client-errors` and `tool-labels`.

ESLint enforces it. The UI may still import `lib/metrics`, `lib/training`, `lib/dates`, `lib/fit/parse` (types only) and `lib/contract`.

Each page slice (4.3–4.5) ends with a click-through on the prod copy. Never press Sync there.

**Visible changes for the user, named once:**

- An unknown activity or thread id renders an `EmptyState` with HTTP 200, instead of Next's 404 page.
- The three pages show a skeleton at once, while the old pages held the previous screen until the server render finished.
- Each tab title starts static ("Activity", "Conversation"). The client view then sets `document.title` to the name, in the same format as today's metadata title.

#### Task 4.1: Activity, health and plan response types into `lib/contract`

- **`ActivityRow` in `contract/activities.ts`:** one explicit type with the `listColumns` fields (`queries/activities.ts:13`, so without `raw`, `syncedAt` and `fitError`).
- **`ActivityListItem`** is `ActivityRow & { gapMps; best1k; best5k; best10k; bestHalf; note; padelSets; padelPartner; padelOpponents }`. It is written out, not `ReturnType<…>`, and `listActivities()` is annotated `: ActivityListItem[]`.
- **The other types move to the contract:**
  - `HealthDay`
  - `PlanningOverview`, `PlanProjection`, `PlanWeek`, `WeekActivity` (its `sport` becomes `Sport`), `WeekWorkout`
  - `ApplyResult`, `ProposalView`
  - `InjuryOverview`
  - `PadelMatch`
  - `Fields`
  - `PadelSet`, defined in the contract and imported by `db/schema` and `metrics/padel.ts:1`
- **Server modules import the types and annotate their functions' return types.** A re-export alone checks nothing.
- **`ActivityView.activity` is `ActivityRow`.** `activityView` builds it with `omit(a, ["raw", "syncedAt", "fitError"])`, exporting `omit` from `queries/activities.ts:6`, because `raw` is already destructured at `activity-view.ts:122`.
- **`training/fitness.ts:4` and `training/review.ts:1-2` point at the contract** for the types they used to take from `queries`.
- **Test:** add `"activityView does not send raw, syncedAt or fitError"` to `activity-view.test.ts`.
- **Check:** `grep -rnE 'from "@/lib/(queries|db)' 'src/app/(app)' src/components src/hooks` lists only:
  - the three server pages;
  - `chat-view.tsx:22` and `use-coach.ts:5`, both handled in Task 4.2.
- **Commit:** "Move activity, health and plan response types into lib/contract".

#### Task 4.2: Sync, status, AI and coach response types into `lib/contract`

- **`contract/sync.ts`** holds `SyncStatus` and `SyncReport`.
  - The result shapes are flattened to `Record<string, number>` or written out: `ActivitySyncResult`, `HealthSyncResult`, `FitSyncResult`.
  - `lib/sync/run.ts` imports them.
  - `StatusBody.sync` uses them, and `SyncReportBody` is deleted.
- **`use-settings.ts` deletes its local `Status` and `HrZones`** and uses `StatusBody`.
  - `settings-view.tsx:13,72` switches to `StatusBody`.
  - `settings-view.tsx:16,29` takes `SyncReport` from the contract.
  - A null health date renders as "—" at `settings-view.tsx:188-192`.
- **Into the contract as plain types:**
  - `AiStatus`, with `OllamaModel` and `AiErrorInfo`
  - `GenerationState`
  - `ReviewState`
  - `InsightState`, with `AiInsight`
  - `Thread`, `ThreadSummary`
  - `CoachThreadContext`, which `db/schema` then imports
- **`FitnessSnapshot` stays in `lib/training`,** which is allowed.
- **Check:** `grep -rnE 'from "@/lib/(sync|ai/(feedback|plan-generator|review|status))|from "@/lib/queries/coach"' 'src/app/(app)' src/components src/hooks` lists only `coach/[id]/page.tsx`.
- **Commit:** "Move sync, status, AI and coach response types into lib/contract".

#### Task 4.3: The activity page reads from the API

- **`use-activities.ts`:**
  - `activityKeys.detail(id) = ["activities", id]`.
  - `activityQuery(id)` with `retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 3`.
  - Mutation hooks `useSaveNote(id)`, `useSavePadel(id)` and `useDeletePadel(id)`, which invalidate `activityKeys.all`.
  - The note and padel saves keep their "Could not save…" text through `meta: { toast: false }` plus a per-call `onError`. Rule: every caller of a hook with the toast off passes its own `onError`.
  - Padel remove has no `onError`, so it gets the global toast. Today it has no catch at all.
- **`page.tsx`** only awaits `params` and renders `<ActivityDetail id={Number(id)} />`.
  - `generateMetadata` is replaced by a static `metadata = { title: "Activity" }`. That removes the double read.
- **New client view `activity-detail.tsx`:**
  - It takes today's JSX unchanged and reads `useQuery(activityQuery(id))`.
  - It shows a skeleton while `data === undefined`, and an `EmptyState` with "Activity not found" on an `ApiError` 404.
  - It sets `document.title` from the activity name.
- **`annotations.tsx`** uses the three hooks, and its `router.refresh()` goes away.
- **`coach-card.tsx` `onFinish`** invalidates `activityKeys.detail(id)` instead of calling `router.refresh()`.
- **`sections.tsx` keeps `lapsToSplits`.** It is a pure function over one activity's laps, which the T5 rule keeps in the browser.
- **Tests:**
  - `query-keys.test.ts`: `"activityQuery key is activities, id"`.
  - `src/app/api/activities/[id]/route.test.ts`, with a temp `DATA_DIR` as in `backup/route.test.ts`:
    - `"GET unknown id answers 404 JSON"`;
    - `"GET known id answers 200 without raw"`.
- **Check:**
  - `npm run check` and `npm run build` pass.
  - `grep -n "lib/queries" 'src/app/(app)/activities/[id]/page.tsx'` gives no output.
- **Click-through on the prod copy:** open an activity; save a note; save and then remove a padel score; refresh the AI feedback; open an unknown id.
- **Commit:** "Render the activity page from GET /api/activities/[id]".

#### Task 4.4: The compare page reads from the API

- **`CompareData = { sport; splitEvery; items: CompareItem[] }`** in `contract/activities.ts`. `compareView` is annotated with it.
- **`use-compare.ts`:**
  - `compareKeys.all = ["compare"]`, outside `["activities"]`.
  - `compareQuery(ids)` with `placeholderData: keepPreviousData`, `enabled: ids.length > 0` and the 404 `retry` from Task 4.3.
- **`page.tsx`** parses `ids` and renders the client view, which:
  - shows today's `EmptyState` when there are no ids or on a 404;
  - shows the skeleton only while `data === undefined`, so picking new ids keeps `CompareView` mounted together with its `mode`.
- **Tests:**
  - `query-keys.test.ts`: `"compareQuery root is compare"`.
  - `src/app/api/compare/route.test.ts`: `"GET with no existing id answers 404 JSON"`.
- **Click-through:** open compare from an activity, add one activity, then remove one.
- **Commit:** "Render the compare page from GET /api/compare".

#### Task 4.5: The coach thread page reads from the API

- **`threadView(id, db)` in `queries/coach.ts`** returns `ThreadView = Thread & { activity: { id; name; date } | null }`. It looks the activity up by id, not through `listActivities()`.
  - `ThreadView` is declared in `contract/coach.ts`.
  - The route adds `answering`, so `queries` does not import `lib/ai`, which would create a cycle. `answering` is informational: nothing on the client reads it.
- **`use-coach.ts`:**
  - `coachKeys = { list: ["coach-threads"], detail: (id) => ["coach-thread", id] }`. The list value is unchanged.
  - The existing uses switch to `coachKeys.list`: `use-coach.ts:13,42` and `chat-view.tsx:123`.
  - `threadQuery(id)` sets `staleTime: 0`, `gcTime: 0` and the 404 `retry`. A visit always fetches the thread, so `useChat` never starts from stale messages.
  - `useDeleteThread` calls `removeQueries` on the detail and invalidates the list.
- **`page.tsx`** renders `<ChatPage id={id} initialQuestion={q} />`, with a static title of "Conversation". The client view:
  - shows the skeleton or the 404 `EmptyState` only while `data === undefined`;
  - mounts `ChatView` once, keyed by the thread id, and never unmounts it on a refetch or refetch error, because that would kill a running stream;
  - sets `document.title` from the thread title.
  - The `?q=` flow keeps working through the `sentInitial` ref.
- **Tests:**
  - `queries/coach.test.ts`: `"threadView attaches the context activity"` and `"threadView returns null for an unknown id"`.
  - `query-keys.test.ts`: `"coachKeys.list stays coach-threads"`.
- **Click-through:**
  - Ask a question, leave the thread, reopen it within a minute: the last reply is there.
  - Open a thread from an activity's "Ask the coach".
  - Delete a thread.
  - Open an unknown id.
- **Commit:** "Render the coach thread page from GET /api/coach/[id]".

#### Task 4.6: ESLint boundary

- **Add this block to `eslint.config.mjs`, before `prettier`.** The `@typescript-eslint` plugin is already registered by `eslint-config-next`, so no new dependency is needed.

  ```js
  { files: ["src/app/(app)/**", "src/components/**", "src/hooks/**"],
    rules: { "@typescript-eslint/no-restricted-imports": ["error", { patterns: [{ group: [
      "@/lib/db", "@/lib/queries", "@/lib/sync", "@/lib/jobs", "@/lib/garmin", "@/lib/backup", "@/lib/auth",
      "@/lib/status", "@/lib/env", "@/lib/ai/*", "!@/lib/ai/languages", "!@/lib/ai/client-errors", "!@/lib/ai/tool-labels"],
      message: "Client code takes types from @/lib/contract and data from src/hooks." }] }] } },
  ```

  - Type imports are already forbidden by default. The reviewer checked this with `npx eslint --rule`.
  - The pattern is `@/lib/ai/*` and not `@/lib/ai`, so the `!` exceptions can re-include their files.

- **Check:**
  - `npm run lint` passes.
  - Add `import { getDb } from "@/lib/db"` and `import type { Thread } from "@/lib/queries/coach"` to one component. Lint must fail on both. Then remove them.
- **Commit:** "Enforce the client import boundary with ESLint".

#### T4 tranche-end check

1. Run `npm run check` and `npm run build`.
2. On the prod copy, every page and `GET /api/coach/[id]` answer 200.
3. The click-throughs of Tasks 4.3–4.5 are done.
4. The final tranche review runs. Do not press Sync on the copy.

### T5. Whole-dataset computations move to the server (branch `refactor`) (done)

**Status: done 2026-11-19.** Commits, task by task:

- 5.1: `8ab96fe` and `8f17994`
- 5.2: `e641a44`
- 5.3: `8882a04`
- 5.4: `ba6b21a`
- 5.5: `087acd0`
- 5.6: `c0d96b6`
- 5.7: `96c9e13`
- 5.8: `0a2033e`
- final-review fixes: `4710746`

Afterwards:

- Only the compare picker's "All activities" list still downloads the full activity list.
- Trends, best efforts, the dashboard widgets, the explorer, the workout link list, goal reference choices, compare suggestions, the plan generation state and the workout preview all get ready numbers from the server.
- The explorer's UTC range bug is fixed.

There are 660 tests, and `npm run build` passes. A Next.js security notice fails some builds at random; the owner handles it on another branch.

On the prod copy (215 activities, today 2026-11-19), I recomputed the old client numbers with `lib/metrics` over the full list. They equal the new endpoints:

- the volume by sport over 27 weeks;
- the load series, 185 days, including the last day;
- this week's and last week's totals.

The other endpoints also answered as expected, and every page answers 200:

- best efforts returned 4 bests;
- the references query returned 40 rows;
- the preview returned "45' @ Z2 116–138 bpm";
- a preview for a missing plan answered 404.

Debt left for the backend step: four hand-written query-string encoders and the inline route schemas, to move into `lib/contract`. The month branch of `rangeStart` is now dead code.

Still unverified in a browser: the owner click-through.

Detailed on 2026-11-18.

- Two Explore reports on `c4c408d` mapped the code.
- Two Plan agents reviewed the draft: one for correctness, one for scope.
- **Owner decision: everything that reads more than one activity moves to the server, including the small filters.**

Today the browser downloads every activity (`GET /api/activities`, about 215 rows, about 180 KB) and runs eight whole-list computations on it. The explorer's range filter uses UTC (`activities-filters.tsx:29-36`), so it can be off by one day near midnight.

**Payoff.** The gain is mainly architectural: the logic moves behind the API, the UTC bug gets fixed, and the server clock judges staleness. Payload savings are small.

After T5:

- **`GET /api/activities` keeps the full list for one screen:** the compare picker's "All activities" browser.
- **User-visible changes:**
  - Dashboard and trends widgets load separately.
  - Explorer and goal-distance typing wait 250 ms plus a round trip, with the old results dimmed meanwhile.
  - The workout preview follows edits after the debounce.
  - Explorer ranges shift by a day near midnight. This is the intended fix.

**Rule.** These stay in the browser:

- per-activity stream shaping: `routePoints`, `recordedMetrics`, `readoutAt`, `computeSplits`;
- formatters, `describeSteps` and `periodStart` applied to DTO dates;
- ECharts option builders.

The pure functions in `lib/metrics` are not rewritten. Their call sites move into `lib/queries`, and endpoints serve them.

**Shared conventions:**

- **Endpoint params.** Endpoints take explicit windows: `from` and `to` (YYYY-MM-DD) plus `today`, which the client sends from `todayLocal()`.
  - If `from` is omitted, the window starts at the earliest relevant activity.
  - The client resolves range keys with `rangeStart(range, today)` built on `addDays`/`addMonths`.
  - Explorer ranges (`all`, `30`, `90`, `365`, `ytd`, where `ytd` = `${today.slice(0,4)}-01-01`) move with their `RANGES` from `activities-filters.tsx:20-27` into `lib/metrics/range.ts`, so the server can import them.
- **Enums.** Route enums use key arrays. `z.enum(RANGES)` takes the labels in zod 4. Add `PERIODS` and `VOLUME_METRIC_KEYS` consts to `lib/metrics/load.ts`.
- **Types.** Response types go in `lib/contract/training.ts` or `lib/contract/activities.ts`. They import the pure `lib/metrics` types (`LoadDay`, `EffortSeries`, `CountBar`, `Effort`) type-only. Nothing in them is a `Map` or a `Date`.
- **Hooks.** They follow the T3 conventions. Keys include `today` and every param. Activity-derived keys sit under `["activities", …]`, so note and padel saves refresh them, and the sync completion already invalidates everything except sync.
- **Debounce.** `useDebouncedValue(value, 250)` goes in `src/hooks` and adds no dependency. Only the debounced value enters a key. Tables dim on `isPlaceholderData`.
- **Tests.** Each query function is tested on `createDb(":memory:")`, and each route is tested on a temp `DATA_DIR`.

**Review Focus item 5 tests:**

- `rangeStart("30", "2026-03-01")` is `"2026-01-30"`.
- `ytd` from `2026-01-01` is `"2026-01-01"`.

Both hold whatever the process TZ.

#### Task 5.1: Trends aggregates

- **`trendsData({ from?, to, sport, period, metric }, db)` in `lib/queries/trends.ts`** returns `TrendsData = { from; to; sports: Sport[]; volume: VolumeData; load: LoadDay[]; calendar: CalendarData; frequency: { weekdays: CountBar[]; months: CountBar[] } }`.
  - `VolumeData = { periods: string[]; bySport: Partial<Record<Sport, number[]>>; count: number }`. `bySport` is the `Object.fromEntries` of `volumeByPeriod`'s `Map`, and `count` drives the empty states at `charts.tsx:53` and `workout-frequency.tsx:13`.
  - `CalendarData = { days: [string, number][]; max: number }`.
- **Numbers must match today's:**
  - `sports` is `sportsIn` over all activities (`trends-view.tsx:41`).
  - Volume, calendar and frequency are filtered by `startLocal >= from` and the sport (`trends-view.tsx:29,33`).
  - `load` is `trainingLoadSeries(all activities, to)` over the whole history, then the days `>= from`. That keeps the CTL and ATL warm-up, and it covers all sports (`charts.tsx:83`).
  - The calendar keeps the inline sum of `charts.tsx:127-133`, including zero-load days, with `max = Math.max(50, …)`. Do not use `dailyLoads`, which skips zero days.
- **`GET /api/training/trends?from&to&sport&period&metric`**, with `trendsQuery(params)` under `["trends", params]`.
- **`VolumeChart`, `FitnessCharts`, `TrainingCalendar` and `WorkoutFrequency`** take the data plus a `to` prop instead of `activities` and the browser's `today()` (`charts.tsx:20,150`). Calls to `.get` on the Map become record lookups.
- **`trends-view.tsx`** uses `trendsQuery`. It keeps `useActivities` only for `<BestEffortsCard activities>` until Task 5.2.
- **`widgets.tsx` VolumeWidget, FitnessWidget and CalendarWidget** (`:170-190`) build the new props client-side with the same `lib/metrics` calls until Task 5.5 replaces them, so this commit builds.
- **Tests:**
  - `"trendsData scopes volume, calendar and frequency to the sport and lists sports over all history"`
  - `"load warms up on activities before from"`
  - `"calendar keeps a zero-load day"`
  - `"from omitted starts at the earliest activity"`
  - the route answers 400 on a bad `period`
- **Commit:** "Serve the trends aggregates from GET /api/training/trends".

#### Task 5.2: Best efforts

- **`bestEfforts({ from?, to }, db)`** returns `BestEffortsData = { window: { from; to }; rows: { effort: Effort; series: EffortSeries }[]; bests: PersonalBest[] }`.
  - The runs are `listActivities(db)` filtered to running, newest first. Do not use `trainingActivities`, which lacks `best1k`, and the tie rule depends on that order.
  - When `from` is omitted, the window starts at the earliest run.
  - `rows` keeps the series with dots or a `carryIn` (`best-efforts-card.tsx:26-32`).
  - `bests` is `personalBests` over every run, whatever the window.
  - `PersonalBest = { key; label; meters; seconds; best: { id; startLocal } | null }` is defined in the contract.
- **`GET /api/activities/best-efforts?from&to`**, with `bestEffortsQuery` under `["activities", "best-efforts", params]`.
- **`BestEffortsCard`** uses the endpoint, and `trends-view.tsx` drops `useActivities`.
- **Tests:** `"bestEfforts keeps the first run on a tie, newest first"`, `"from omitted starts at the earliest run"`.
- **Commit:** "Serve best efforts from GET /api/activities/best-efforts".

#### Task 5.3: Activity search API

- **`searchActivities` (`queries/activities.ts:66`) grows:**
  - It gains `sports?: Sport[]` next to the existing `sport?`, which the AI tool spreads (`tools.ts:90`), so both stay.
  - `from?` and `to?` keep today's semantics.
  - `text?` matches `name`, `locationName` and `note` as today. A new `textAll?: true` widens it to `typeKey`, `padelPartner` and `padelOpponents` for the explorer. The text filter runs in JS on the server, over the same joined string the client used (`activities-explorer.tsx:56-59`), so case and accent behaviour do not change.
  - `similarTo?: number` keeps `findSimilar(reference, all)`.
  - `limit?: number | null`: `null` means no limit, `undefined` keeps 20, and a number is clamped to 1..50.
- **It returns `{ total; rows; counts: Partial<Record<Sport, number>>; totals: { count; distance; time; elevGain; load } }`.**
  - `counts` covers the whole history, ignoring the filters (`activities-explorer.tsx:42-46`).
  - `totals` covers the filtered rows (`activities-totals.tsx:7-27`).
  - The count and totals include padel annotations, so the `padelMatches` join must be in every query that filters on padel text.
- **`GET /api/activities/search?sports&from&to&q&textAll&similarTo&limit`.**
- **Tests:**
  - `"searchActivities clamps a numeric limit to 50, defaults to 20, and null is uncapped"`
  - `"text matches a padel partner only with textAll"`
  - `"counts cover the whole history"`
  - `"similarTo returns the activities near the reference"`
  - the existing `tools.test.ts:61-63` still passes unchanged
- **Commit:** "Grow the activity search for the explorer, links and compare".

#### Task 5.4: The explorer and the workout link list use search

- **`activities-explorer.tsx`:**
  - It uses `searchQuery({ sports, from: rangeStart(range, today), q: debouncedText, textAll: true, limit: null })` under `["activities", "search", params]`, with `keepPreviousData`.
  - The table dims on `isPlaceholderData`.
  - The local UTC `rangeStart` in `activities-filters.tsx` is deleted.
  - Sport chips read `counts` (a record: update the Map uses at `activities-filters.tsx:46,113,126`).
  - The header and empty state read the sum of `counts` instead of `data.length` (`activities-explorer.tsx:86,166`).
  - `activities-totals.tsx` renders `totals`.
  - Sorting stays client-side over the returned rows.
- **`workout-dialog.tsx:239-252`** gets its linkable activities from search with `from`/`to` = day ±14 and `limit: null`, then merges `candidates` as today.
- **Check:** `grep -n "useActivities" 'src/app/(app)/activities' src/components/plan/workout-dialog.tsx` gives no output.
- **Commit:** "Filter the explorer and the workout link list on the server".

#### Task 5.5: Dashboard widgets reuse the T5 endpoints

- **Volume, Fitness and Calendar** call `trendsQuery` with today's windows.
  - The windows are 77 days rounded to the week start, 90 days and 182 days (`widgets.tsx:168,183,189`).
  - They are computed from `todayLocal()` with `addDays`, replacing the browser `daysAgo`.
- **Bests** calls `bestEffortsQuery({ to: today })` and reads `bests`.
- **Week** calls `searchQuery` twice, for this week and last week (`from`/`to` from `periodStart`, `limit: 0`), and reads `totals`. This replaces `weekTotals` at `widgets.tsx:76-85`.
  - Today's upper bound is `"9999"`, so this week's call omits `to`.
- **Recent** calls `searchQuery({ limit: 6 })`.
- **Afterwards**, `widgets.tsx` calls neither `useActivities` nor `lib/metrics` aggregates.
- **Test:** `"week totals split on Monday"`, through `searchActivities` with this week's and last week's windows.
- **Commit:** "Feed the dashboard widgets from the T5 endpoints".

#### Task 5.6: Goal reference choices and compare suggestions

- **`referenceChoices({ sport, distanceKm?, before?, includeId? }, db)`** moves `goal-dialog.tsx:63-78`.
  - `sport` accepts `GOAL_SPORTS`, including `multisport`, through `sameSport`.
  - The distance band is ±35%, and the activity needs a duration and a date before the event.
  - `includeId` is the saved `goal.referenceActivityId`.
  - It filters first, then takes 40 rows, newest first by `startUtc`. Note in a comment that the cap can drop the goal's own reference, as today.
- **`GET /api/activities/references?…`**, under `["activities", "references", params]`, with a debounced `distanceKm` and `enabled: open`.
- **`compare-picker.tsx`** takes "Similar" from `searchQuery({ similarTo: items[0].id, limit: null })`. The "All activities" list keeps `activitiesQuery()`, which is the last full-list user.
- **Test:** `"referenceChoices keeps the goal's own reference outside the distance band"`.
- **Commit:** "Serve goal reference choices and compare suggestions from the server".

#### Task 5.7: Plan generation state judged on the server

- **`planningOverview(db, now = Date.now())`** returns `PlanningOverview = { active: PlanState | null; plans: PlanState[]; goals }`, where `PlanState = Plan & { generating: boolean }`.
  - `generating` is `status === "running"` with a heartbeat younger than 3 minutes (`use-plans.ts:22-28`).
  - `Plan` stays the DB row type.
- **`planningQuery`'s `refetchInterval`, `generation-banner.tsx` and `plan-view.tsx:166`** read `generating`. `isGenerating` is deleted, and the `GenerationBanner` prop becomes a `PlanState`.
- **Tests:**
  - `"generating is false once the heartbeat is older than 3 minutes"`, using `now`.
  - `query-keys.test.ts:39-44` switches to `generating: true`.
- **Commit:** "Judge plan generation staleness on the server".

#### Task 5.8: Workout preview on the server

- **`POST /api/workouts/preview`** takes `{ spec, planId? }`, with `spec` validated by `specSchema`. It returns `{ steps, durationS, text }`.
  - It uses `resolveWorkout({ spec }, planId ? getPlan(planId) : null)` (`queries/planning.ts:30`) and `describeSteps`.
  - The static segment wins over `workouts/[id]`.
- **`workout-dialog.tsx:192-206`** uses a debounced `useQuery`, with `enabled: open && spec !== null`. The dialog stops calling `useFitness` and `usePlanning`. The user-visible change is that the preview follows edits after the debounce.
- **Test:** `"preview expands a run spec with the plan's zones"`.
- **Commit:** "Preview workouts on the server".

#### T5 tranche-end check

1. Run `npm run check` and `npm run build`.
2. `grep -rn "useActivities\|activitiesQuery" 'src/app/(app)' src/components` lists only `compare-picker.tsx`.
3. On the prod copy, every page answers 200, and each new endpoint's numbers match the old client computation for the same `today`. Compare once by hand, for trends and for the dashboard week totals.
4. Owner click-through:
   - trends toggles and dashboard widgets;
   - explorer filters and typing;
   - the workout preview and the workout link list;
   - the goal reference list;
   - compare "Similar".

### T6. Forms with react-hook-form (branch `refactor`) (done)

**Status: done 2026-11-20.** Commits by task:

- 6.1: `4391eac`, `7efc52d`
- 6.2: `ea4a9e4`
- 6.3: `62f556c`, `0749f0f`
- 6.4: `3c22cc7`, `be16b20`
- 6.5: `437f42e`, `3333396`
- 6.6: `7424cc2`
- Final-review fixes: `b07048a`

All nine forms use react-hook-form. They follow three patterns:

- Contract-direct `zodResolver`: VDOT, new plan, injury, pain and note.
- Per-field pipes: goal.
- Path-mapped form schemas: workout and build plan.
- Padel is the exception: `validateMatch` errors map to their set row.

Readable messages live in the contracts. No hand-copied rule remains in a component. No reachable state leaves a disabled submit without a visible message: Preview and both Build actions surface root errors, and padel Save is enabled when the grid is empty. Editing a skipped workout keeps it skipped.

Checks: 703 tests pass, and `npm run build` passes after retries on the Next.js security notice. Still unverified in a browser: the owner's click-through.

Detailed on 2026-11-19:

- An Explore report on `acd5e58` mapped the forms.
- Two Plan agents reviewed the first draft. That draft piped whole form schemas into contract schemas, which puts errors on contract paths the form does not have, so this version replaces it.
- **Owner decision: convert all nine forms.**

**Why.** Seven forms keep their values in `useState`. They either `safeParse` a contract schema on every render, or check by hand and duplicate server rules: the `painInput` refine, the VDOT 25 to 85 bounds, the injury trims. Errors only disable Save, or show the first issue with no field. No form uses a `<form>`.

**De facto standard.**

- Libraries: react-hook-form and `@hookform/resolvers/zod`. `@hookform/resolvers` 7.x supports zod 4 and the three-generic `useForm<z.input<S>, unknown, z.output<S>>`.
- Components: shadcn `field` (Field, FieldLabel, FieldError, FieldDescription, FieldGroup…), with RHF `Controller` for Radix widgets.

**How each form validates.** The goal is to keep server rules in one place and to make every error land on a field that exists.

- **Contract direct.** Fields take the contract's names and types: `valueAsNumber`, or a `Controller` mapping `"none"` to null and a select string to a number. Then `zodResolver(contractSchema)` runs with no form module. This applies to VDOT, new plan, injury, pain and note.
- **Per-field pipe.** Where the user types something the contract does not have, a form schema in `src/lib/forms/<name>.ts` converts each such field on its own. For example, `distanceKm: z.string().transform(km→m).pipe(goalInput.shape.distanceM)`, so the error stays on `distanceKm`. This applies to the goal form.
- **Path map.** Where the form shape differs throughout (workout, build plan), the form schema is `z.object(formShape).superRefine((f, ctx) => { const r = contract.safeParse(toContract(f)); if (!r.success) for (const i of r.error.issues) ctx.addIssue({ code: "custom", message: i.message, path: mapPath(i.path) }) }).transform(toContract)`.
  - `mapPath` takes the longest matching prefix from a per-form `PATHS` record and falls back to `["root"]`, shown with `errors.root?.message`.
  - The contract stays the single source of rules.
- Tests assert that `issues[0].path` equals the form field name. The form modules are pure and run in the node test environment.

**Conventions:**

- **Validation timing.** `mode: "onTouched"`: errors show after a field is touched. Save stays disabled while `!formState.isValid`, as today. So errors on untouched fields still show only once touched.
- **Form placement.** The `<form className="contents">` goes inside `<DialogContent>`, wrapping the fields and `DialogFooter`, because the content is portalled. Never render a form dialog inside another `<form>`.
- **Button types.** `Button` has no default type, so every non-submit button gets `type="button"`:
  - fitness-card "Use the estimate again" (:94);
  - goal Delete (:226) and injury Delete (:184);
  - workout Delete, Skip and Unlink (:464, :472, :484);
  - build-plan add and remove a fixed session, plus the two non-default build actions;
  - annotations Discard and Remove score (:53, :218).
- **Radix focus.** Radix controls pass the Controller's `ref` to their trigger, so focus on the first error works.
- **Resetting dialogs.** Use the existing patterns instead of `reset` in effects: render the form body inside the dialog content so it unmounts on close (the workout dialog already mounts only when open), and keep the injury edit key on `updatedAt`.
- **Hook types.** Each form's own task gives its hook payload the contract input type, replacing `object`, `unknown` and `NewPlan`.
- **Lint boundary.** `src/lib/forms/**` is added to the `files` of the client-boundary ESLint block, so a form module cannot import server code.

**Visible changes:**

- field-level error messages;
- Enter in a single-line field submits when the form is valid, and Enter in a textarea still adds a newline;
- closing an "Add" dialog with Esc or an outside click discards what was typed.

#### Task 6.1: Setup, the VDOT dialog and the new-plan form

- **Install:**
  - `npm i -E react-hook-form @hookform/resolvers` (exact versions), then `npx shadcn add field --yes`, without overwriting `label` and `separator`.
  - `git diff package.json` shows only the two packages.
  - Add `src/lib/forms/**` to the ESLint boundary block.
- **VDOT** (`fitness-card.tsx`): `zodResolver(SETTING_SCHEMAS["training.vdot"].omit({ setAt: true }))`.
  - `value` uses `valueAsNumber`; the note is trimmed and `""` becomes null.
  - `setAt` is added in `onSubmit`.
  - The hand bounds check (:49) goes.
  - Rename `const reset = useClearVdot()` (:48) to avoid the clash with RHF.
- **New plan** (`new-plan-view.tsx`): fields `name`, `goalId` (a Controller mapping `"none"`↔null), `startDate`, `endDate` and `activate`, with `zodResolver(planCreate)`.
  - The refine message lands on `endDate`, as its path already says.
  - `useCreatePlan` takes `z.input<typeof planCreate>`; `NewPlan` goes.
  - `chooseGoal` uses `setValue(…, { shouldValidate: true })`.
- **Tests:** `"vdot schema without setAt rejects 90"`, `"planCreate reports end before start on endDate"`.
- **Commit:** "Add react-hook-form and use it for the VDOT and new-plan forms".

#### Task 6.2: Injury and pain dialogs

- **Injury:** `zodResolver(injuryInput)` with fields named as the contract.
  - The hand checks at `injury-card.tsx:197` go.
  - `notes ""` becomes null in `onSubmit` (or `.transform` on the field).
- **Pain:** a Controller on each scale Select maps `"none"`↔null and `"3"`↔3, then `zodResolver(painInput)`.
  - The contract refine already uses path `["during"]`.
  - The hand check at `:277` goes.
  - Zod skips an object refine while any field has an issue, so the test needs a valid `date`.
- **Hook types:** unchanged. `useSaveInjury` already takes `z.input`, and `useLogPain` takes the output type.
- **Tests:** `"painInput reports a missing scale on during"`, `"injuryInput trims area"`.
- **Commit:** "Use react-hook-form for the injury and pain dialogs".

#### Task 6.3: Goal dialog

- **`src/lib/forms/goal.ts`:** `goalForm`, with per-field pipes into `goalInput.shape`:
  - `distanceKm` → `distanceM`;
  - `targetTime` "h:mm:ss" → `targetTimeS`, through `parseDuration`, which moves here from `goal-dialog.tsx:35-44`. A string that does not parse gives "Use h:mm:ss" on `targetTime`; today it silently becomes null.
  - `tentative` → `dateStatus`;
  - `referenceActivityId` string → number or null;
  - `notes ""` → null.
  - The remaining fields reuse `goalInput.shape` directly.
- **The reference list** keeps `referencesQuery`, fed by `watch()`.
- **Edits** send the full body, as today; the server's `goalPatch` accepts it.
- **Tests:**
  - `"parseDuration reads h:mm:ss and mm:ss"`
  - `"goalForm converts km and duration and maps tentative"`
  - `"goalForm reports a zero distance on distanceKm"`
  - `"goalForm reports a bad time on targetTime"`
- **Commit:** "Use react-hook-form for the goal dialog".

#### Task 6.4: Workout dialog

- **`src/lib/forms/workout.ts`:** these move here with the form: `Form`, `initialForm`, `specOf`, `STRUCTURED` and `defaultTitle`.
- **`workoutForm`** uses the path-map pattern into `workoutInput.omit({ status: true })`. `status` defaults to `"planned"`, and editing a skipped workout must not reset it. `workoutInput` has no refine, so `omit` is allowed.
- **PATHS:**
  - `spec.min` and `durationS` → `minutes`;
  - `spec.work.reps` → `reps`;
  - `spec.work.min` and `spec.work.km` → `workValue`;
  - `spec.work.recMin` → `recMin`;
  - `distanceM` → `distanceKm`;
  - `title` → `title`;
  - anything else → `root`.
- **Lower bounds.** `specOf` clamps reps to at least 1 and drops non-positive work, so only the upper bounds become field errors. A `minutes` value under 5, which makes `spec` null, gives an explicit "At least 5 minutes" on `minutes`.
- **Dependent fields.** `changeKind` uses `getValues()` and `setValue(…, { shouldValidate: true })`.
- **Defaults.** `defaultValues` come from `initialForm` at mount; the dialog mounts only while open.
- **The preview** keeps its debounce over `specOf(watch())`.
- **`useSaveWorkout`** takes `z.input<typeof workoutInput> | WorkoutPatch` instead of `object`.
- **Tests:**
  - `"workoutForm builds a structured run spec"`
  - `"workoutForm drops work for strength"`
  - `"workoutForm reports 700 minutes on minutes"`
  - `"workoutForm never sends status"`
- **Commit:** "Use react-hook-form for the workout dialog".

#### Task 6.5: Build-plan form

- **`makeBuildPlanForm(goals, today)` in `src/lib/forms/plan.ts`** is a factory, because the derivation at `build-plan-form.tsx:187-198` reads goals, the season choice and today. `seasonOn` and `seasonChoice` become form fields. The path map goes into `buildInput`; `inputs.*` keeps its nesting, so it maps 1:1, and `inputs.goalIds` goes to `root`.
- **Enter runs Preview**, so it never creates a plan. Build and Build with AI are `type="button"` with `onClick={handleSubmit(fn)}`.
- **Async defaults.** A wrapper renders the inner form only once the plan suggestion has arrived, with `defaultValues` built from it. That replaces today's early return at `:241`.
- **Hook types.** `usePreviewPlan` and `useBuildPlan` take `z.input<typeof buildInput>` and the build request type instead of `unknown`.
- **Tests:**
  - `"buildPlanForm uses the last race as end date when the season is on"`
  - `"buildPlanForm reports an empty fixed title on inputs.fixed.0.title"`
- **Commit:** "Use react-hook-form for the build-plan form".

#### Task 6.6: Activity note and padel score

- **Note:**
  - `MAX_NOTE_LENGTH` (10 000) moves from `queries/annotations.ts:6` to `contract/activities.ts`. `noteInput` gets `.max(MAX_NOTE_LENGTH)`, and `queries/annotations.ts` and the note route import it from the contract.
  - The form uses `zodResolver(noteInput)`.
  - Dirty tracking keeps its trim semantics: `dirty = watch("text").trim() !== (formState.defaultValues?.text ?? "").trim()`. After a save, `reset({ text })`.
  - ⌘/Ctrl+Enter calls `handleSubmit(onSubmit)()`.
  - Save stays gated on `dirty`, not on `isValid`.
- **Padel:** `src/lib/forms/padel.ts`, `padelForm`, over the grid `{ rows: {us, them}[3], superTiebreak, partner, opponents }`.
  - It derives the sets as `annotations.tsx:91-103` does (`toSet`, the super tie-break on set 3, a blank row ending the list, the third set only at one set all).
  - A `superRefine` runs `validateMatch`. Messages matching `/^Set (\d):/` go to path `["rows", n-1]`, and the others ("Enter at least one set", best of 3) go to `root`.
  - Disabled cells pass `disabled` only to `<Input>`, never to `Controller`/`register`, because RHF drops disabled values.
  - `useSavePadel` takes `z.input<typeof padelMatchInput>`.
- **Tests:** `"padelForm reports an invalid second set on rows.1"`, `"noteInput rejects 10 001 characters"`.
- **Commit:** "Use react-hook-form for the activity note and padel score".

#### T6 tranche-end check

- `npm run check` and `npm run build` pass.
- No hand-copied rules remain in components: the VDOT 25/85 check, the pain and injury hand checks, and the client-side `safeParse` on render.
- Owner click-through on the prod copy. For each form:
  - valid save;
  - a field error under the right field;
  - Enter submits (Preview for the build form);
  - reopening an "Add" dialog starts empty;
  - editing a skipped workout keeps it skipped.

### R. Fixes from the PR #7 code review (branch `refactor`)

On 2026-12-01 a `code-review` pass at level high found 10 issues in PR #7. A Plan agent then checked each one against `83acb0b`. Seven are confirmed, and finding 8 is only partly right. Findings 4, 5 and 6 are dropped as not worth the code (see "Dropped").

Each task writes its failing test first. Before every commit, check that `git branch --show-current` prints `refactor`, then run `npm run check` gated on its own exit code, then `git status`. Run `npm run build` once at the end.

Never call `POST /api/sync` or `GET /api/status` on the prod copy, and do not open `/settings` there either, because its status card loads `/api/status`.

#### Task R.A: Release the sync lock (findings 1 and 3)

- **Finding 1.** In `src/lib/sync/run.ts`, `runLocked`'s `finally` writes `last_sync` before it releases the lock. If that write throws (for example `SQLITE_BUSY`), the lock is never released, and every sync answers 409 for 10 minutes.
  - **Fix:** inside the existing `finally`, wrap the write in `try { setState(...) } finally { releaseLock(db, owner) }`.
  - **Test:** in `run.test.ts`, extend `"startSync logs a failed background run instead of rejecting"` to assert `getSyncStatus(db).running === false` after the `waitFor`.
- **Finding 3.** A Ctrl-C or `kill` on the CLI sync leaves the 10-minute lease held.
  - **Fix:**
    - Export `releaseSync(db, owner)` from `run.ts`.
    - In `scripts/sync.ts`, call `claimSync` and `runLocked` directly, so the script holds the owner.
    - Add `process.once("SIGINT" | "SIGTERM", () => { releaseSync(db, owner); process.exit(130); })`.
  - **Rejected alternative:** a shorter lease. The heartbeat only fires between steps and once per FIT file, so a short lease could expire inside a long step and let a second sync start.
  - **Remaining gap:** `kill -9` still falls back to the 10-minute expiry.
  - **Test:** `"releaseSync frees the lock for its owner only"`.
- **Commit:** "Release the sync lock when last_sync fails or the CLI is interrupted".

#### Task R.B: Release the activity when feedback fails before streaming (finding 2)

- **Bug.** In `src/lib/ai/feedback.ts`, `streamActivityFeedback` has nothing between `beginRun` and `streamText` that calls `endRun` on a throw. The activity stays in the in-flight map, and every later request for it answers 409 until the server restarts.
- **Fix:** wrap everything after `beginRun` in `try { … } catch (e) { endRun(key, controller); throw e; }`, the same way `chat.ts` does since `187c689`.
- **Test** `"a failure before streaming releases the activity so the next request is not busy"`:
  - Load the detail, then close the DB with `db.$client.close()`. `activityFeedbackInput` reads the DB, so the call throws.
  - The call must throw with a non-busy error, and `isRunning("activity:1")` must be false.
  - Run it alone with `-t` while it is still red, because until the fix it leaves `activity:1` busy for the other tests in the file.
- **Commit:** "Release the activity when feedback fails before streaming".

#### Task R.C: Settings PUT and the cached value (findings 8 and 9)

- **Finding 9.** `PUT /api/settings/[key]` with the JSON body `null` reaches `body.value`, throws a `TypeError`, and `route()` answers 500.
  - **Fix:** right after the parse, answer `badRequest('Expected {"value": …}')` when the body is null or not an object.
  - Keep the `request.text()` + `MAX_BYTES` flow.
- **Finding 8.** `useSaveSetting` writes the value the client sent into the cache, not the value the server parsed and stored.
  - **Fix:** `fetchJson<SettingValue>` and `onSuccess: (saved) => setQueryData(settingKeys.detail(key), saved)`.
- **Tests** in a new `src/app/api/settings/[key]/route.test.ts`, using the temp `DATA_DIR` setup from `search/route.test.ts`:
  - `"PUT with a null body answers 400"`
  - `"PUT returns the stored, trimmed value"`, with `{"value":" gpt-oss "}` → `"gpt-oss"`.
- **Commit:** "Answer 400 to a null settings body and cache the stored value".

#### Task R.D: Cap the explorer search (finding 7)

- **Bug.** The search API rejects `q` longer than 200 characters with a 400, but the explorer input has no `maxLength`. A long paste replaces the whole table with "Could not load the activities".
- **Fix:**
  - Add `SEARCH_TEXT_MAX = 200` to `src/lib/contract/activities.ts`.
  - Use it in the search route's `.max()`, and as `maxLength` on the input in `activities-filters.tsx`.
- **Test:** none, because there is no component test setup. On the prod copy, paste 250 characters into the search box: the input must stop at 200 and the table must stay.
- **Commit:** "Cap the explorer search at the length the API accepts".

#### Task R.E: Lint boundary for relative imports (finding 10)

- **Bug.** The client-boundary patterns in `eslint.config.mjs` only match `@/…` specifiers. `src/lib/forms/**` uses relative imports, so a `../db` or `../queries/…` import there passes lint.
- **Fix:** build the restricted group from one list of module names, and map each name to both `@/lib/<name>` and `../<name>`. Do the same for `ai/*` and its three `!` exceptions.
- **Check:** `echo 'import { getDb } from "../db"; export const x = getDb;' | npx eslint --stdin --stdin-filename src/lib/forms/probe.ts` exits 0 before the fix and must fail after it.
- **Commit:** "Apply the client import boundary to relative imports".

#### Dropped

- **Finding 6, `getEnv` parses on each call.** That is by design (`env.ts:3`). The parse covers 10 keys and costs microseconds next to the proxy's HMAC. A memo would need a reset in about 15 test files that stub env, and in tests that re-stub within one case.
- **Finding 5, `searchActivities` loads every match.** Also deliberate. The coach reads `total` and the week widget reads `totals`, so a SQL `LIMIT` would need a second `COUNT`/`SUM` path whose null handling could drift from `sumTotals`. At about 215 rows there is nothing to gain.
- **Finding 4, three trends requests on the dashboard.** One shared query would change the Volume widget's empty state. Measure first: read the three `/api/training/trends` timings in the dev log on the prod copy. Act only if they exceed about 50 ms, by sharing a `today-182` query between Fitness and Calendar.

#### Later

`lib/contract`, `lib/metrics` and `lib/training` are imported by the client, but they are outside the lint `files` globs. Add them when the shared package is split out.

## Later (the backend step, not part of this plan)

On 2026-12-01 the owner chose FastAPI (Python) for the backend. It replaces the Hono plan written here before, so no step below uses Hono. The `hono` package in `package-lock.json` is a dependency of the `shadcn` CLI and has nothing to do with this.

- Port each route handler to a FastAPI path operation. FastAPI exceptions and an exception handler replace `route()`, `notFound`, `badRequest` and `busy` (about 87 sites in 35 route files). Pydantic request models replace `readBody` and `readQuery`. The browser must keep receiving the error shape that `fetchJson` reads today: `ApiErrorBody` (`{ error, code?, hint? }` in `src/app/api/_lib/http.ts`), and for the padel 400 an `errors` list that `fetchJson` joins. Deferred from T4 on 2026-11-17.
- Pick one source of truth for the contract. The zod schemas in `lib/contract` cannot run in Python. The likely choice is Pydantic models that FastAPI exports as OpenAPI, with a TypeScript client generated from that spec (`openapi-fetch` is already a dependency). The client-side zod schemas used by the forms in `lib/forms` then need the same rules, or a generator.
- Port the server logic the routes call: `lib/sync`, `lib/queries` (Drizzle to a Python database layer on the same SQLite schema and `drizzle/` migrations), `lib/jobs`, the FIT parsing and the AI coach. The coach uses the AI SDK (`ai`, `ai-sdk-ollama`) and the data stream protocol, so the chat route needs a Python Ollama client and a stream format the UI can read.
- Move the scheduler, the AI job runner and `inflight` (today `globalThis` maps) into the backend process. `cancelAiJob` and coach `stop` then work across processes.
- Push progress with SSE instead of polling every 1.5 to 4 s.
- The UI also imports `lib/metrics`, `lib/training`, `lib/dates` and the `lib/fit/parse` types at runtime. With a Python backend these stay in the frontend or are duplicated in Python. Decide per module whether the browser still needs it once the endpoints return the computed numbers (T5 moved the whole-dataset ones already).

## Execution

Use subagent-driven development: one fresh implementer and one fresh reviewer per task. Tasks depend on each other's interfaces (1.2 to 1.3, T2 contract to T3 hooks to T4 pages), and a reviewer gate per task catches a wrong signature before the next task builds on it.

## Verification (end to end, after each tranche)

1. `npm run check` exits 0, and `npm run build` succeeds.
2. Use `run-prod-copy` and open every page: dashboard, activities, an activity, compare, trends, health, plan, coach, settings. Do a create, edit and delete on a goal and a workout. Do not start a sync on the prod copy (it asks Garmin for a token, see CLAUDE.md); check the sync status display only. Ask the coach one question.
3. Run the tranche's own grep checks: no `Response` in `src/lib` (T1), no inline `queryFn` in components (T3), lint boundary (T4).
