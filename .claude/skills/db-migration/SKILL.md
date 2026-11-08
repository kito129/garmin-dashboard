---
name: db-migration
description: Use when changing src/lib/db/schema.ts, adding a column or table, or writing a migration.
---

# Change the database schema

Migrations in `drizzle/` are generated. Never edit them by hand.

## Steps

1. Edit `src/lib/db/schema.ts`.
2. Run `npm run db:generate`. Read the new `drizzle/NNNN_*.sql` file and check that it contains only what you meant (a renamed column often shows up as drop plus add, which loses data).
3. Put new reads and writes in `src/lib/queries/*`. Nothing else touches the DB.
4. Write a test next to the query that opens `createDb(":memory:")`. The in-memory DB runs every migration, so the test fails if the SQL is wrong.
5. Run the migration on real data with the `run-prod-copy` skill. Opening the copy applies the new migration to a copy of prod.
6. Run `npm run check`, then commit following the Working rules in CLAUDE.md. The commit includes `schema.ts`, the new `.sql` file and `drizzle/meta/`.

## Rules

- A migration that has been applied in prod is never rewritten. Fix it with a new migration.
- Columns added to existing tables need a default or must allow null, because prod already has rows.
- Never run `drizzle-kit migrate` by hand. The app migrates on open.
