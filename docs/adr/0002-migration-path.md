---
status: accepted
date: 2026-12-02
decision-makers: owner
---

# 0002: Migration path

## Context and Problem

The Next.js app serves 18 route groups under `src/app/api`, all behind one error shape `{error, code?, hint?}`. The boundary refactor (#7) made the HTTP API the only path between browser and server. The backend has to take over these groups without a period where nothing works, and it has to be multi-user, which the SQLite schema is not (no table has a user column).

## Considered Options

1. Strangler fig with Postgres from the start: a new multi-user schema in the backend, groups move one at a time.
2. Parallel rewrite with a single cutover.
3. Port single-user on SQLite first, then add tenancy and Postgres.

## Decision Outcome

Option 1, the strangler fig with Postgres from the start:

1. Next `rewrites` forward each ported `/api/<group>` (or sub-path) to FastAPI. Paths and the error shape stay the same, so the UI does not change.
2. The backend owns a multi-user Postgres schema through Alembic. Drizzle and SQLite stay only for unported groups and are deleted with the last one.
3. A one-off importer, extended by each port, loads the owner's SQLite rows and FIT files for that port's tables as user #1.
4. Every port ships a parity test: the same fixture data gives the same JSON as the Next handler. The TypeScript unit tests of ported math become pytest cases with the same expected numbers. For FIT data, a normalizer turns the Python SDK output into today's stored shape (camelCase keys and enum values, epoch-ms dates, unknown integer keys dropped, array fields as lists), and the parity test compares it with golden JSON from the TS parser on synthetic fixtures or Garmin's public test files.
5. Only one process requests Garmin tokens for a given key at any time. Staging and dev use a separate key or keep ingestion off for the owner, and the VPS runs without `GARMIN_API_KEY` until the backend's own sync takes over.

## Consequences

- Data diverge during the migration: unported pages read SQLite while ported ones read Postgres. The owner accepted this.
- Unported handlers are single-tenant. Before friends arrive (M5), every unported group answers 404 to non-owner sessions.
- Two schema tools coexist for a while (Drizzle for SQLite, Alembic for Postgres) on different databases, never on the same one.
- A local-only script diffs the TS and Python FIT parsers over every file in `data/fit` whenever either SDK version is bumped. It is never committed with real recordings.

## More Information

- Owner decisions of 2026-12-02 in `docs/superpowers/plans/2026-12-02-beta-roadmap-process.md`.
- The boundary plan's "Later" section: `docs/superpowers/plans/2026-11-08-frontend-backend-boundary.md`.
