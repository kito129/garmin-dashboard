---
status: accepted
date: 2026-12-28
decision-makers: owner
---

# 0011: Tenancy

## Context and Problem

No table in the SQLite schema has a user column. About 50 friends will share one Postgres database, and one user must never read another's rows. Several keys would also collide between users: health days are keyed by `(kind, date)`, settings by `key`, and only one training plan can be active.

## Considered Options

1. A `user_id` column, filtered in the repository layer, guarded by tests.
2. The same column plus Postgres row level security (RLS).
3. One schema or one database per user.

## Decision Outcome

Option 1.

- Every table that holds user data has a non-null `user_id` that references `users`. A test lists every table of the models and fails for one without `user_id`, unless it is on a short allowlist of shared tables.
- Repository functions take the user as a required argument. No query on a user-owned table runs without it.
- Keys include the user: settings are `(user_id, key)`, health days get `user_id` in their key, and "one active plan" becomes one per user.
- Activities (M3 and M4) get an internal id and a unique `(user_id, provider, external_id)`. Garmin's activity id stops being the primary key.
- The isolation suite has two users. User A writes through the api, and user B reads, changes and deletes through the same endpoints and gets nothing of A's. Each ported group adds its endpoints to it.

RLS is not used now. The app connects as the Postgres superuser that the compose file creates, and a superuser bypasses every policy. RLS would need a second role, a per-request setting and policies on every table. Revisit it if a second service or a person with SQL access starts reading this database.

## Consequences

- A repository function that forgets the filter is a data leak. The table guard does not catch it, so the isolation suite and review must.
- New shared tables need an explicit line in the allowlist, which a reviewer sees.

## More Information

- Spike #68. Context map: ADR-0000.
- PostgreSQL 17 row security, read 2026-12-28: https://www.postgresql.org/docs/17/ddl-rowsecurity.html ("Superusers and roles with the BYPASSRLS attribute always bypass the row security system").
