# Delivery process

How a bug report or an idea becomes a change in prod. Agents run most of it through three project skills: `triage`, `issue-to-pr` and `verify-release`. The owner approves, merges and releases.

## Lifecycle

```mermaid
flowchart LR
    A[Report] --> B[Triage] --> C[Ready] --> D[Pull request] --> E[Merge] --> F[Release] --> G[Verify in prod]
```

`status:needs-triage` → triage → `status:ready` → branch → pull request with `Closes #N` → merge → release PR merged → deploy → `verify-release` → release note.

- Friends report through the in-app Feedback button. The backend opens an issue labelled `status:needs-triage` and `source:beta`. Friends write in Italian; triage rewrites in English.
- The owner files issues with the Task or Bug form.
- Branch names follow the issue type: feature → `feat/<N>-<slug>`, bug → `fix/<N>-<slug>`, anything else → `chore/<N>-<slug>`. Branches are cut from `main`.
- Agents never merge. The owner merges after green CI. The repo is private on GitHub Free, so no ruleset enforces this; the skills and `CLAUDE.md` do.

## Definition of Ready

An issue is ready when the owner has set `status:ready` and it has every one of these sections, filled in:

1. **Context**: why the change is needed.
2. **Area**: one bounded context from `docs/adr/0000-context-map.md`.
3. **Acceptance criteria**: Given/When/Then as bullets, one scenario per group with a blank line between groups:
   - **Given** a starting state
   - **When** an action
   - **Then** the visible result (add `- **And** …` lines as needed)
4. **First failing test**: its name and assertion. Infra issues (compose, CI, deploy) put their Verification command here.
5. **Likely files**.
6. **Out of scope**.
7. **Verification**: commands to run and what to see in the app.
8. **Blocked by**: issue numbers (`#N`), or "none". Every listed issue is closed.

The Task form, `issue-to-pr` and the backlog checks all use this list. An empty section, or one that reads `_No response_`, makes the issue not ready.

Size is `s` (about 150 changed lines) or `m` (about 400). Generated files don't count. Anything larger is split at triage.

## Feature loop

`issue-to-pr` runs steps 1 to 6. Each step leaves evidence in the pull request body.

1. **Design.**
   - A feature of size `m` goes through brainstorming, then a short plan in the PR description.
   - A bug is reproduced first, and its regression test is the first failing test.
2. **Dev with TDD.** The failing test from the issue comes first, then the least code that passes it, then a refactor. One commit per step.
3. **Run locally** on the owner's data. This is `run-prod-copy` until M5, then docker compose restored from the latest backup with ingestion off, and with the observability stack.
4. **Acceptance in the browser.** Claude in Chrome walks every Given/When/Then and the issue's Verification. It also walks one neighbouring journey, to catch a regression. Before clicking a delete, it replaces `window.confirm` with `() => true`. An issue that changes only the api, with no page to walk, is accepted with pytest and a curl walk against docker compose.
5. **Read the signals** for new errors, warnings, slow spans or failed jobs during the acceptance. Before M1 that means the dev server output. From M1 the app (including `run-prod-copy` until M5) sends telemetry to the local `otel-lgtm`, and the signals are read through the `grafana-local` MCP server, errors included as Tempo exceptions; GlitchTip runs only in prod (ADR-0007). `docker compose logs` is the fallback. Anything new is a bug: back to step 2.
6. **Pull request.** CI must be green; from M1 that includes the Playwright smoke. The body lists the acceptance steps walked, the signal query and its result, and screenshots where the UI changed.
7. **Merge**, by the owner, closes the issue.
8. **Per release**, `verify-release` runs after the deploy:
   - the Playwright smoke against prod as `tester`;
   - each issue's Verification, walked in Chrome as `tester`;
   - a query for new errors since the deploy, filtered by `service.version`.

   A regression becomes a new `type:bug` issue, `priority:p0` if it blocks use or loses data, and the p0 lane applies. The summary goes on the merged release-please pull request, because GitHub releases have no comments.

## Definition of Done

**For an issue, checked at merge:**

- CI is green and the PR title is a Conventional Commit.
- The test came first: a regression test for a bug, a parity test for a port.
- The acceptance was walked in the browser, and the PR holds its evidence.
- No new errors or warnings showed up in the local signals during the acceptance.
- Logs added by the change carry no request bodies, tokens, API keys, emails or health values.
- If the change contradicts an ADR, a new ADR supersedes it.
- The merge closed the issue.

**For a release, checked after the deploy:**

- (from M2) `verify-release` passed: smoke green, every issue's Verification walked, no new errors since the deploy.
- The release note is posted.

## Triage and ranking

- Triage runs weekly. A duplicate gets a "+1" comment on the original, so demand gets counted, and is closed.
- Priority:
  - `priority:p0` blocks use or loses data;
  - `priority:p1` is asked for by several friends;
  - `priority:p2` is the rest.
- A declined request closes as "not planned", with a reason.
- Backlog items move into Beta 1.x when that milestone empties.
- A feature issue carries an **Evidence** line: the survey score and number of "indispensable" votes, or the number of `source:beta` reports and +1s. Survey-derived issues also get `source:survey`.
- **Measure step:** after each wave, a short follow-up survey (same scale as the first) plus the feedback reports re-rank the Backlog. The aggregates go into `docs/research/`.

## Environments during the migration

From M1 to M8 there are two prods:

- the **Mac prod**: the current Next.js app on SQLite, owner only, deployed with `make deploy VERSION=x.y.z`;
- the **VPS**: the new stack, with friends from M5 on.

How releases and checks split between them:

- Every release deploys to the VPS. The Mac prod keeps getting every release until M8, built with an empty `API_ORIGIN`, so it runs the Next handlers and the single password (ADR-0010).
- `verify-release` checks only the VPS, and only the groups already ported, because `tester` gets 404 elsewhere.
- The Mac prod keeps today's check: `run-prod-copy` plus a click-through by Claude in Chrome or the owner.
- At M8 the Mac prod is retired and this section goes away.

## Releases

- release-please keeps a release pull request open. Merging it tags the release.
- The tag is deployed (ADR-0004), and the version shown in Settings is checked.
- Rollback starts the previous image. Migrations only go forward, so a migration that breaks is fixed forward.
- **p0 lane:** triage the bug at once, then merge the fix pull request, then merge the release pull request straight away.
- The owner posts an Italian release note to the friends' chat, drafted from `CHANGELOG.md`, naming the `source:beta` reports that were fixed.
