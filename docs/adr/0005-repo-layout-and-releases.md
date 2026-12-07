---
status: proposed
date: 2026-12-07
decision-makers: owner
---

# 0005: Repo layout, releases, CI and local compose

## Context and Problem

ADR-0001 adds a FastAPI backend (uv, ruff, pyright, pytest, SQLAlchemy 2.1, Alembic, a Procrastinate worker) beside the Next.js 16 app, which sits at the repo root. Today one release-please root package bumps `package.json` and tags `vX.Y.Z`, `scripts/deploy.sh` builds from that tag with `git archive`, and CI runs two jobs on every PR and every push to `main`. The repo is private on GitHub Free, so it has no rulesets and gets $12 of Actions compute a month (about 2,000 Linux minutes). The questions are where the backend lives, how a release versions two stacks, how CI avoids running everything on every change, and what `docker compose` starts locally.

## Considered Options

Layout:

- **A. Next stays at the root, backend in `backend/`.** Root tooling must learn to skip `backend/`: unanchored Python patterns in `.gitignore` (`.venv/`, `__pycache__/`, `.ruff_cache/`, `.pytest_cache/`), `backend/` in `.prettierignore`, ESLint `globalIgnores`, the `tsconfig` exclude, `outputFileTracingExcludes` and `.dockerignore` (otherwise every backend edit invalidates the web image's `COPY . .` layer). lint-staged gains a `*.py` entry for ruff and husky stays where it is. About two hours of work.
- **B. Move Next to `frontend/` (or `web/`) beside `backend/`.** `tsconfig` paths, the `@` alias, `next typegen`, `drizzle.config.ts`, `vitest.config.mts` and `next.config.ts` are relative and move unchanged. Everything else changes:
  - `git mv` of about 20 root files plus the 498 tracked files under `src/`, `public/` and `drizzle/`;
  - `.gitignore`, whose patterns are anchored to the root (`/node_modules`, `/.next/`, `/data/`, `/public/maplibre/`, `/backups/`);
  - `Dockerfile` paths and both compose `build.context` values;
  - CI `working-directory` and `cache-dependency-path`;
  - the 14 Makefile targets that call `npm`;
  - `deploy.sh`, which must still build pre-move tags because `make rollback VERSION=0.5.0` archives the old layout;
  - `env-data.sh` and the default `DATA_DIR`. The untracked `data/` and `backups/` folders move by hand, and `backups/` is the prod bind mount;
  - husky's "project not in git root" setup (`cd .. && husky frontend/.husky`);
  - `.prettierrc.json` `tailwindStylesheet`, `components.json`, `.claude/settings.json` (`Read(./.env)`);
  - 16 lines with `src/` paths in CLAUDE.md, 4 in skills, and the memory files.

  About one day of agent work plus a deploy check on a prod copy, and every unmerged branch rebases across the move.

Releases:

- **R1. One root package, one version.** Keep `".": "0.5.0"`, `release-type: node`, `include-component-in-tag: false` and the `v*` tags. The root path collects commits from `backend/` too. `extra-files` bumps the backend.
- **R2. Two packages with `linked-versions`.** Both carry the same number, but two components cannot both write `vX.Y.Z`, so tags become `web-vX.Y.Z` and `backend-vX.Y.Z`. `deploy.sh resolve_version`, the CHANGELOG history and the manifest need a bootstrap. The gain is a changelog per side.
- **R3. Independent versions.** A deploy would need a pair of versions, which breaks "one release = one deploy of the whole stack".

CI:

- **C1. Workflow-level `paths`.** A skipped workflow leaves its checks Pending, and the skills that check "green CI" with `gh pr checks` see nothing for that side.
- **C2. One workflow, `dorny/paths-filter@v4` and job-level `if`.** A job skipped by a conditional reports Success.

## Decision Outcome

Proposed: **A + R1 + C2**, with one dev `compose.yaml` and an opt-in observability profile.

- **Layout A.** Moving Next costs a day and touches prod scripts while Drizzle and SQLite still live in the web app. Revisit with a superseding ADR once the last group is ported and Drizzle is deleted; the move is cheap then.
- **Releases R1.** `release-please-config.json` keeps `"packages": {".": {...}}` and adds:
  ```json
  "extra-files": [
    { "type": "toml", "path": "backend/pyproject.toml", "jsonpath": "$.project.version" },
    { "type": "toml", "path": "backend/uv.lock", "jsonpath": "$.package[?(@.name.value=='rrc-backend')].version" }
  ]
  ```
  The release PR bumps `pyproject.toml` but not `uv.lock` unless told to (release-please #2455, #2561). The TOML parser wraps values, so the filter needs `name.value`; plain `name` matches nothing. The package name `rrc-backend` is hardcoded there. That entry was verified on release-please 17.6.0, bundled by `release-please-action@v5.0.0`; the repo pins `@v4` (17.3.0), so bump the action when the backend lands. Versions here never carry a prerelease suffix, so uv's `1.0.0a1` normalisation does not apply.
- **CI C2.** `ci.yml` keeps one workflow. A `changes` job (`pull-requests: read`) sets `web` (root config, `src/**`, `public/**`, `drizzle/**`, `package*.json`, `Dockerfile`) and `backend` (`backend/**`). Shared paths set both: `openapi/**`, `compose.yaml`, `.github/**`, `release-please-config.json`. Jobs `web`, `web-image`, `backend` (`uv sync --locked`, ruff, pyright, pytest on a Postgres service container) and the compose smoke of ADR-0008 run on their filter. A last job `ci` has `needs` on all of them and `if: always()`, and fails when any of them failed or was cancelled. Rulesets do not exist here, so `ci` is the single check the skills read. It also works as a required check if rulesets ever arrive.
- **Local compose.** `compose.yaml` with `name: rrc-dev` holds `web`, `api`, `worker`, `db` (Postgres) and `otel-lgtm`. Profiles only add services, so a "ci profile without observability" is not possible. Instead `otel-lgtm` sits under `profiles: [observability]`, the root `.env` sets `COMPOSE_PROFILES=observability` for local dev, CI runs a plain `up` with `OTEL_SDK_DISABLED=true`, and no service `depends_on` otel-lgtm. `docker-compose.dev.yml` and the `compose-dev-*` targets fold into it.
- **Shared files.** `openapi/rrc-api.json` sits beside `openapi/garmin-personal.json`, and the generated TS types go beside `src/lib/garmin/schema.d.ts`; ADR-0006 decides the client and the drift check. The root `.env.example` stays the web's and holds compose interpolation such as `COMPOSE_PROFILES`. `backend/.env.example` covers api and worker through pydantic-settings. Compose sets container-network URLs (`DATABASE_URL`, the OTLP endpoint) in `environment:`, as it does today for `OLLAMA_BASE_URL`.

## Consequences

- Good: tags, `deploy.sh`, the manifest and CLAUDE.md commands stay as they are. One release PR, one CHANGELOG and one version cover web, api and worker.
- Good: a docs-only PR runs only the filter, gate and title jobs, a web-only PR skips the backend job, and a backend-only PR skips both web jobs.
- Bad: **adding `compose.yaml` hijacks the Mac prod.** Compose prefers `compose.yaml` over `docker-compose.yml`, so every bare `docker compose` call would target the new stack: the Makefile `COMPOSE`, `deploy.sh` (`ps -q rrc`, `up -d --no-build`), `env-data.sh` and `compose-backup`. In the same PR, rename the prod file to `compose.mac-prod.yml` and default `COMPOSE_FILE` to it in the Makefile and both scripts (`deploy.sh` already honours `COMPOSE_FILE`). The project name stays `garmin-dashboard`, so the volume `garmin-dashboard_rrc-data` is kept. `guard_dev_idle` in `env-data.sh` switches to `compose.yaml`. The Mac file goes when ADR-0004's VPS takes over.
- Bad: release PRs opened by the Actions token get no CI. The first backend release PR's diff must be read for the `uv.lock` line, and the `backend` job running `uv sync --locked` on the push to `main` is the backstop.
- Bad: a backend-only fix also bumps the web's version. With one deploy of the whole stack, that number is still accurate.
- Minutes, estimated from the 2026-12-03 runs (4 and 5 minutes per job): a full-stack PR costs about 20 minutes on the PR (web 4, image 5, backend 3, smoke 8) and 12 on `main`, so 35 to 55 minutes with one extra push. That leaves room for about 35 full-stack PRs a month; filtered PRs cost less. Whether GitHub rounds each job up to a whole minute is unconfirmed. ADR-0008 reviews the real use after the first month.

## More Information

- Owner's choices: layout A now or B now; R1 or R2 (a changelog per side); the backend folder and package name (`backend/`, `rrc-backend`); the name of the Mac prod compose file during the overlap; bumping `release-please-action` to v5.
- release-please manifest docs, `linked-versions`, `include-component-in-tag`, `exclude-paths`: github.com/googleapis/release-please/blob/main/docs/manifest-releaser.md (read 2026-12-07).
- release-please-action v5.0.0 bundles release-please 17.6.0 (2026-04-22); v4.4.1 bundles 17.3.0 (2026-02-20).
- `uv.lock` extra-file with `name.value`: jeffrichley/pytest-drill-sergeant issue #222 (2026-11-27); alrayyes/hush-hush-python PR #267 (2026-10-16, tested on 17.6.0 and 17.11.2).
- GitHub docs, troubleshooting required status checks (skipped workflow is Pending, skipped job is Success), and Actions billing ($12 included on Free): docs.github.com (read 2026-12-07).
- dorny/paths-filter README, v4 on Node 24, REST API for PRs: github.com/dorny/paths-filter (read 2026-12-07).
- Docker Compose docs, profiles and `compose.yaml` precedence: docs.docker.com/compose (read 2026-12-07).
- Next.js 16 `output.md` on tracing roots in monorepos: `node_modules/next/dist/docs` (next 16.4.5).
- FastAPI full-stack template uses `backend/` + `frontend/` and `compose.yml` (read 2026-12-07).
