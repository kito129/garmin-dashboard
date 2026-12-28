# Finish M1 and deliver M2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:subagent-driven-development` inside each issue, driven by the project skills `tranche-step` and `issue-to-pr`. GitHub issues hold the task-level steps; this file holds the decisions, the order and the rules.

**Goal:** Close what is left of M1, then deliver M2 Identity & tenancy as draft PRs, from this one chat.

**Architecture:** One orchestrator (this chat) owns the working tree, the commits and the PRs. Subagents draft, implement and review. The owner's Chrome session ("Waiting for command") does the browser acceptance.

**Tech stack:** FastAPI, Pydantic v2, SQLAlchemy 2.1, Alembic, Postgres 17, Next.js 16.4, Playwright.

**Spec:** `docs/roadmap.md` (M1, M2 rows), epics #54 and #55, spikes #67 #68 #69, ADR-0002, 0004, 0006, 0008.

## Context

The owner asked to read the last six chats, find what is missing for production, finish the pending work and take the next milestone from one chat, in parallel where work does not collide, stopping only for critical decisions.

What the chats show:

- Sessions passed one folder around by message. Each waited for "free", and the owner carried prompts by hand to a Chrome tester (one arrived cut off, one hit a stopped server).
- #177 and #178 had no browser check because Chrome was not connected.
- The owner merges in batches, so blocked issues wait on merges more than on code.

State on 2026-12-28: M1 has 37 issues closed. Open: #94 and #95 (draft PRs #177 and #178, green except a GitGuardian false positive), #90 and #96 (owner only), epics #54 and #108. M2 has only its epic and three ADR spikes. The Mac prod runs 0.15.0. The VPS is not ordered.

## What is missing for production

Owner steps, in this order. No agent can do them, and `verify-release` (an M2 exit criterion) needs them.

1. Mark GitGuardian incident 44333821 as a false positive, then merge #177 and #178. A trial merge shows no conflict.
2. #90: order the server, choose the subdomain, set up Tailscale, the Telegram bot and the uptime account.
3. #96: run `provision.sh`, create the Coolify app, set the secrets, deploy.

Problems found, fixed by this plan:

- #96 runs the smoke with `DASHBOARD_PASSWORD=…`, but `e2e/smoke.spec.ts` reads `E2E_PASSWORD`, so it would fail.
- The repo is public. `docs/process.md` and `deploy/README.md` still say private and ask for a deploy key. The GHCR images are still private, so the PAT stays needed.
- `docs/roadmap.md` still says "Now: M0".

Friends still need M3 (sync and upload), M4 (activities and load) and M5 (backups, feedback, PWA) before wave 1.

## Decisions

Owner, 2026-12-28: the Mac prod keeps getting every release until M8. Password reset is a single-use link made by the owner, with no SMTP.

Defaults, accepted with this plan and written as ADRs 0010 to 0012:

- **Sessions (0010).** Random token, only its SHA-256 in Postgres, 30 days. Cookie `rrc_sid`, HttpOnly, SameSite=Lax, Secure on https. argon2 through `pwdlib`. Roles `owner` and `member`.
- **Links (0010).** Invites (7 days) and resets (24 hours) share one table: hashed, single use. A reset ends that user's sessions.
- **Login protection (0010).** Writes need an `Origin` that matches the public host. The api sees that host only as `X-Forwarded-Host`, which it trusts because only the web container can reach it. Ten failed logins for one email in 15 minutes answer 429. The count is in memory, since one api process runs. Cost: someone can block a friend's login for 15 minutes.
- **Next side (0010).** `src/proxy.ts` asks `/api/me`. If the api does not answer, access is refused (503), never granted. Members get 404 on every `/api/*` path outside the ported list.
- **Two modes (0010).** An empty `API_ORIGIN` means password mode, as today. The value is inlined at build time through `env` in `next.config.ts` and drives both rewrites and proxy. Its default becomes empty.
- **Mac prod (0010).** Every ported group keeps its Next handler until M8. This replaces the Mac line of ADR-0004 and "ported handlers are deleted" in the roadmap plan. Cost: each port exists twice until M8.
- **Rollback (0010).** Coolify takes the compose file from `main` and the images from `RRC_VERSION`. `DASHBOARD_PASSWORD` and `AUTH_SECRET` therefore stay set on the VPS, known only to the owner: without them, an older image would let everyone in.
- **Tenancy (0011).** `user_id` on every user-owned table, filtered in the repository layer. A test fails for any table outside a short allowlist without it. No RLS now: the app connects as a superuser, which bypasses it. Activities (M3, M4) get an internal id and unique `(user_id, provider, external_id)`.
- **Encryption (0012).** `MultiFernet` on provider credentials only, keys from `ENCRYPTION_KEYS`, plus a rotation command. Health data relies on TLS, a closed Postgres port and encrypted off-box backups (M5). No LUKS, because it would need an unlock at every boot.

## What approving this plan authorizes

- Accepting ADRs 0010 to 0012 as above.
- Creating the issues below **with `status:ready`**, a label that is normally yours, without a second approval of the drafts. The same for #19, after its missing sections are filled in.
- Editing #96 (smoke command, owner user first), and closing epic #108 once its exit criteria are checked.
- Pushing branches, opening draft PRs, and sending test requests to your Chrome session.
- Drafting the M3 issues locally at the end. Nothing of M3 is created or built.

Not authorized: merges, deploys, touching the Mac prod, force-push, stacked PRs.

## Issues

Drafts go to `.superpowers/backlog/m2/`, then `node scripts/github/create-issues.mjs`. A is a docs PR that closes #67, #68 and #69, with no new issue.

| Round | Item                                                                   | Size | Needs merged | Proof                                                         |
| ----- | ---------------------------------------------------------------------- | ---- | ------------ | ------------------------------------------------------------- |
| 1     | **A** ADRs 0010 to 0012, this plan, `process.md` and roadmap text      | –    | –            | Prettier check                                                |
| 1     | **B** Identity tables and the tenancy guard (`0002_identity.py`)       | m    | –            | `test_every_table_has_a_user_id_or_is_allowlisted`            |
| 1     | **D** Encrypted column type and key rotation (`backend/app/crypto.py`) | s    | –            | `test_value_is_unreadable_in_the_database`                    |
| 1     | **E1** Ported-path list and the member deny rule, as a pure function   | s    | –            | `member gets 404 on an unported group`                        |
| 1     | **P** Deploy docs for a public repo                                    | s    | #177, #178   | no "private repository" text left                             |
| 2     | **C** Login, logout, `/api/me`, create-user command                    | m    | B            | `test_login_sets_a_session_cookie_and_me_returns_the_role`    |
| 2     | **G** Importer for user #1 and the `tester` refresh                    | m    | B            | `test_refresh_copies_owner_rows_but_no_connection_or_session` |
| 3     | **E2** Next uses the api session; smoke logs in as `tester`            | m    | C, E1        | `api down refuses access`; CI smoke green                     |
| 3     | **F** Invites, signup and reset links in the api                       | m    | C            | `test_an_invite_works_once`                                   |
| 3     | **H1** Per-user settings api and the isolation suite                   | m    | C            | `test_user_b_never_reads_user_a_settings`                     |
| 4     | **H2** Forward `dashboard.layout` and `charts.prefs`                   | s    | E2, H1       | layout kept per user in the browser                           |
| 4     | **I** Signup and reset pages, owner's invite card                      | m    | E2, F        | browser walk                                                  |
| 4     | **J** Garmin key card in Settings: stored encrypted, never returned    | m    | D, E2        | `test_the_key_is_never_in_a_response`                         |

What each issue must also carry:

- **B** creates every M2 table in one migration, so later issues do not race for the next revision. It fixes `test_migrate.py`, which hardcodes `0001_baseline`.
- **C** and **G** add the "create the owner user" and "import the owner's data" steps to `deploy/README.md`. G covers how the SQLite file reaches the server over Tailscale.
- **D** and **J**: the app starts without `ENCRYPTION_KEYS`; only saving a key fails, with a clear message.
- **E2:**
  - `/api/login` and `/api/logout` are static routes, so their rewrites go in `beforeFiles`.
  - CI and the dev stack get a seeded user. `e2e/compose.ci.yaml` unsets the run-time `API_ORIGIN`, so CI proves the inlined value.
  - The smoke checks the version, not the sync text, which needs `/api/status`.
  - Sign out moves to the sidebar. Members see no status, AI or backup cards, and make no `/api/sync` or `/api/status` calls.
  - Signup and reset paths are added to the proxy's public paths.
- **H2** forwards the two settings keys by name. `ai.*` and `training.*` stay on Next.
- **J** only stores the key and extends the isolation suite. The signup page links to Settings instead of repeating the form. Nothing on the VPS calls Garmin before M3.

Members will still see nav pages and widgets that do not load. Hiding them is M5, before anyone is invited.

```mermaid
flowchart LR
  R1["Round 1: A, B, D, E1, P"] --> R2["Round 2: C, G"] --> R3["Round 3: E2, F, H1"] --> R4["Round 4: H2, I, J"] --> Z["Close M2"]
```

**While a round waits for merges:** #53 as a Chrome session on a prod copy (each failure becomes a bug draft), then #19.

## How the agents work

- **One writer branch at a time** in the folder: no worktrees and no second clone. Inside one issue, one implementer may take `backend/` while another takes `src/`.
- **Only the orchestrator** switches branches, runs the checks, commits explicit paths and pushes.
- **In parallel, without touching the tree:** issue drafts, exploration for the next issue, review of the previous branch, CI watching.
- **One independent reviewer per PR.** It gets the issue and `git diff origin/main...<branch>`, not the implementer's conclusions. For C, E2, F, H1 and J the brief adds a security checklist. Confirmed findings are fixed before the PR.
- **Browser acceptance** for E2, H2, I and J. The orchestrator starts the stack, checks that it answers, then sends the Chrome session one complete message: URL, commit, scenarios, limits (no edits, git or servers) and report format. The branch does not change until the report is back. If the session is gone, a Playwright script walks the same scenarios and the PR says so.
- **Api-only PRs** (B, C, D, F, G, H1) are accepted with pytest and a curl walk on compose. A records this exception in `docs/process.md`.
- **Test stacks:** compose on :3001 with throwaway users. Password mode on :3010 with `API_ORIGIN= DASHBOARD_PASSWORD=<throwaway>`. Never :3000, the Mac prod.
- **After each merge,** merge `main` into the open branches and regenerate `openapi/rrc-api.json` and `rrc-api.d.ts`.
- **Stop for the owner only if** something could lose data, expose a secret or health data, cost money, or contradict an accepted ADR. Other choices go in the PR under "My calls". When every remaining item needs a merge, say which PRs to merge and stop.

## Harness²: take the method, not the tool

[Harness²](https://github.com/google-research/harness2) (Google Research, Apache-2.0) improves an agent's prompts, skills and memory while the model stays fixed. It runs the same task with and without an edit, keeps what the comparison supports, and saves the lesson.

We do not install it. It drives OpenCode or Codex, not Claude Code, and its documented setup uses paid Vertex AI models on Linux with Codex's sandbox off. This repo already has the parts it edits, so we add the loop:

1. **Reflect.** After each PR, note what the reviewer, CI or Chrome caught that the implementer missed, with the PR as evidence. Notes stay in `.superpowers/` and go into the next briefs.
2. **Probe.** Before changing a skill, run one past diff with a known bug through a reviewer with the old text and the new one. Keep the change only if it does better. One run each is a hint, not proof.
3. **Compose.** One `chore` PR at the end of M2 updates `review-lessons.md` and the skills. The owner merges it, so no agent rewrites its own rules unseen.

The same comparison suits The Chef's prompts in M7 (#65, #77). Nothing is built for it now.

## Steps

- [ ] 1. `git pull --ff-only` on `main`. Confirm the Chrome session answers and can open a page.
- [ ] 2. Write the drafts with all Definition of Ready sections, check them against this plan, dry-run, create.
- [ ] 3. Edit #96. Check the exit criteria of #108 and close it, or list what is missing.
- [ ] 4. Round 1, with A first. P starts once #177 and #178 are merged.
- [ ] 5. Rounds 2, 3 and 4. Start each item as soon as what it needs is merged.
- [ ] 6. Closing `chore` PR: lessons, and `verify-release` updated for the `tester` login.
- [ ] 7. Check every exit criterion of #55 with its evidence. Update the roadmap and the project memory. `verify-release` needs a live VPS and the owner's request; without it M2 stays open on that one criterion.
- [ ] 8. Draft the M3 issues locally, report, and stop.

## Review Focus

Each line gets a test in the issue that owns it.

1. The api is down or slow: pages refuse access with an error, never open access (E2).
2. A build with empty `API_ORIGIN`: login and settings work as today (E2, H2).
3. A member calls `/api/backup` or `/api/activities/1/insight` by hand: 404 (E1, E2).
4. An invite or reset link is opened twice at the same moment: one succeeds (F).
5. `ENCRYPTION_KEYS` is missing or wrong: saving fails with a clear error, and no key text reaches the logs (D, J).

## Verification

- Every commit: `npm run check`, plus the backend check from `CLAUDE.md` when `backend/` changes.
- Every PR: CI green, reviewer findings resolved, acceptance report and local Grafana error query in the body.
- End of M2, on compose: the owner creates an invite, a new user signs up without a Garmin key and saves a dashboard layout, and the owner's layout does not change. The new user gets 404 on `/api/activities` and can sign out. `tester` passes the smoke.
