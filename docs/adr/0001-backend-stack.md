---
status: accepted
date: 2026-12-02
decision-makers: owner
---

# 0001: Backend stack

## Context and Problem

The app is a single-user Next.js 16 app whose route handlers do all the server work. The multi-user beta needs a separate backend for sync jobs, tenancy and the AI coach. The owner knows Python, FastAPI and Pydantic well and chose FastAPI over Hono on 2026-12-01. This ADR fixes the libraries around it, so every backend issue starts from the same stack.

## Considered Options

- FastAPI + Pydantic v2 with SQLAlchemy 2.1 and Alembic.
- FastAPI with SQLModel.
- Keep everything in Next.js route handlers.

## Decision Outcome

FastAPI + Pydantic v2, with:

| Concern             | Choice                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| Settings            | pydantic-settings                                                                                         |
| Database            | SQLAlchemy 2.1 + Alembic (not SQLModel, still 0.0.x and labelled beta)                                    |
| Packaging           | uv, with `uv.lock` committed                                                                              |
| Lint and format     | ruff                                                                                                      |
| Types               | pyright in CI; ty 1.0 runs alongside without failing the build                                            |
| Tests               | pytest against a real Postgres (testcontainers locally, a service container in CI)                        |
| FIT files           | `garmin-fit-sdk` from PyPI, pinned to the same version as `@garmin/fitsdk` and bumped together            |
| Garmin Personal API | `GarminPersonalApiClient` from Garmin's `connect-personal-api-python`, fed the per-user token from the DB |

Backend packages follow the bounded contexts in `docs/architecture/context-map.md` (one package per context). Domain math stays in pure functions, as `src/lib/metrics` does today, so ported TypeScript tests become pytest cases with the same expected numbers.

## Consequences

- FIT decoding is CPU-bound and holds the GIL (an estimated 1.5–2 s for the largest file). It runs in the worker, never inside an async request handler.
- The FIT SDK is under Garmin's FIT Protocol License: install it from PyPI, never copy its source into the repo, and never publish our own benchmarks of it (§2f).
- Never use `PersonalApiAuthenticator` from the Garmin client. Its single JSON token cache would swap tokens between users and cause 429s. The client is synchronous (`requests`), so it runs in a thread or in the worker, and our own backoff handles 429.
- Python ≥ 3.12, which the Garmin client requires.

## More Information

- Owner decision for FastAPI: 2026-12-01 (memory `project-backend-fastapi`).
- Research of 2026-12-02 in the beta plan, `docs/superpowers/plans/2026-12-02-beta-roadmap-process.md`, sections "Research facts" and "Garmin code research".
- garmin-fit-sdk on PyPI (21.223.0, 2026-12-01): https://pypi.org/project/garmin-fit-sdk/
- connect-personal-api-python (Apache-2.0): https://github.com/garmin/connect-personal-api-python
