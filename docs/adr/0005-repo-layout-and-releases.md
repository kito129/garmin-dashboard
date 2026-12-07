---
status: accepted
date: 2026-12-07
decision-makers: owner
---

# 0005: Repo layout, releases, CI and local compose

## Context and Problem

ADR-0001 adds a FastAPI backend (uv, ruff, pyright, pytest, SQLAlchemy 2.1, Alembic, a worker from M3) beside the Next.js 16 app, which sits at the repo root. Today one release-please root package bumps `package.json` and tags `vX.Y.Z`, `scripts/deploy.sh` builds from that tag with `git archive`, and CI runs two jobs on every PR and every push to `main`. The repo is private on GitHub Free, so it has no rulesets and about 2,000 Linux Actions minutes a month. The questions are where the backend lives, how a release versions two stacks, how CI avoids running everything on every change, and what `docker compose` starts locally.

## Considered Options

Layout:

- **A. Next stays at the root, backend in `backend/`.** Root tooling learns to skip `backend/`: unanchored Python patterns in `.gitignore` (`.venv/`, `__pycache__/`, `.ruff_cache/`, `.pytest_cache/`), `.prettierignore`, ESLint `globalIgnores`, the `tsconfig` exclude, `outputFileTracingExcludes` and `.dockerignore`, so a backend edit doesn't invalidate the web image's `COPY . .` layer. lint-staged gains a `*.py` entry for ruff. About two hours of work.
- **B. Move Next to `frontend/` beside `backend/`.** It moves about 20 root files and the 498 tracked files under `src/`, `public/` and `drizzle/`, and changes the anchored `.gitignore`, the Dockerfile and compose paths, CI working directories, 14 Makefile targets, `deploy.sh` (which must still build pre-move tags for `make rollback`), `env-data.sh`, the default `DATA_DIR`, husky, `components.json`, `.claude/settings.json`, and the `src/` paths in CLAUDE.md, skills and memory files. About one day plus a deploy check on a prod copy, and every open branch rebases across the move.

Releases:

- **R1. One root package, one version.** Keep `".": "0.5.0"`, `release-type: node`, `include-component-in-tag: false` and the `v*` tags. The root path collects commits from `backend/` too.
- **R2. Two packages with `linked-versions`.** Two components cannot both write `vX.Y.Z`, so tags become `web-vX.Y.Z` and `backend-vX.Y.Z`, and `deploy.sh`, the changelog and the manifest need a bootstrap. The gain is a changelog per side.
- **R3. Independent versions.** A deploy would need a pair of versions, which breaks "one release, one deploy of the whole stack".

CI:

- **C1. Workflow-level `paths`.** A skipped workflow leaves its checks Pending, and the skills that check CI with `gh pr checks` see nothing for that side.
- **C2. One workflow, `dorny/paths-filter@v4` and job-level `if`.** A job skipped by a conditional reports Success.

## Decision Outcome

**A + R1 + C2**, with one local `compose.yaml` and an opt-in observability profile.

- **Layout A.** Moving Next costs a day and touches prod scripts while Drizzle and SQLite still live in the web app. A superseding ADR can move it once the last group is ported and Drizzle is gone.
- **Releases R1.** `release-please-config.json` keeps `"packages": {".": {...}}`. The version in `backend/pyproject.toml` stays static. The api image gets the release version as the `VERSION` build arg (ADR-0004).
- **CI C2.** `ci.yml` stays one workflow. A `changes` job (`pull-requests: read`) sets two filters, and jobs run on them with job-level `if`. There is no gate job.
  - `web`: root config, `src/**`, `public/**`, `drizzle/**`, `scripts/**`, `openapi/garmin-personal.json`, `package*.json`, `Dockerfile`.
  - `backend`: `backend/**`.
  - Both: `openapi/rrc-api.json`, `src/lib/contract/rrc-api.d.ts`, `compose.yaml`, `.github/**`, `release-please-config.json`.
  - Jobs: `web` (`npm run check`, `npm run build`); `backend` (`uv sync --locked`, ruff, pyright, pytest on a Postgres service container, then the contract drift check of ADR-0006 after `setup-node`); and the compose smoke of ADR-0008. The smoke builds the web image's production target and replaces today's separate image job. If `compose.yaml` builds a dev target instead, the smoke job builds the production target as an extra step.
- **Local compose.** `compose.yaml` with `name: rrc-dev` is the default stack: `web`, `api`, `migrate` (ADR-0004), `db` (Postgres) and `otel-lgtm`. The `worker` service arrives in M3. `otel-lgtm` sits under `profiles: [observability]`, because profiles only add services. The root `.env` sets `COMPOSE_PROFILES=observability` for local dev, CI runs a plain `up` with `OTEL_SDK_DISABLED=true`, and no service `depends_on` otel-lgtm. `docker-compose.dev.yml` and the `compose-dev-*` targets fold into it. The VPS file is `deploy/compose.vps.yaml` (ADR-0004).
- **Mac prod file.** Compose prefers `compose.yaml` over `docker-compose.yml`, so the new file would capture every bare `docker compose` call. In the same PR the Mac prod file becomes `compose.mac-prod.yml` with `name: garmin-dashboard`, which keeps the volume `garmin-dashboard_rrc-data`. The Makefile, `deploy.sh` and `env-data.sh` default `COMPOSE_FILE` to it, `guard_dev_idle` switches to `compose.yaml`, and CLAUDE.md's compose-dev commands change. The Mac file goes at M8.
- **Shared files.** `openapi/rrc-api.json` sits beside `openapi/garmin-personal.json`. The generated types live at `src/lib/contract/rrc-api.d.ts` (ADR-0006). The root `.env.example` stays the web's and holds compose settings such as `COMPOSE_PROFILES`. `backend/.env.example` covers the api through pydantic-settings. Compose sets container-network URLs (`DATABASE_URL`, the OTLP endpoint) in `environment:`, as it does today for `OLLAMA_BASE_URL`.

## Consequences

- Good: tags, the manifest and `make deploy` stay. `deploy.sh`, `env-data.sh` and CLAUDE.md change in the compose PR. One release PR, one changelog and one version cover the whole stack.
- Good: a docs-only PR runs only the filter and title jobs, a web-only PR skips the backend job, and a backend-only PR skips the web job.
- Bad: release PRs opened by the Actions token get no CI. The push to `main` runs the jobs as a backstop.
- Bad: a backend-only fix also bumps the web's version. With one deploy of the whole stack, that number is still accurate.
- The minutes budget lives in ADR-0008.

## More Information

- release-please manifest docs, `linked-versions`, `include-component-in-tag`: github.com/googleapis/release-please/blob/main/docs/manifest-releaser.md (read 2026-12-07).
- GitHub docs, troubleshooting required status checks (a skipped workflow is Pending, a skipped job is Success): docs.github.com (read 2026-12-07).
- dorny/paths-filter README, v4 on Node 24: github.com/dorny/paths-filter (read 2026-12-07).
- Docker Compose docs, profiles and `compose.yaml` precedence: docs.docker.com/compose (read 2026-12-07).
- Next.js 16 `output.md` on tracing roots in monorepos: `node_modules/next/dist/docs` (next 16.4.5).
