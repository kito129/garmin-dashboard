---
name: run-prod-copy
description: Use to see a change working in the real app on production data. Starts the dev server on a scratchpad copy of the latest prod backup, on port 3010, from the main folder.
---

# Run the app on a copy of production data

Use this to check a UI or query change against the owner's real history. It never touches the production container, and it never contacts Garmin.

## Steps

1. Confirm the folder and branch: `git worktree list` must show one entry, and `git branch --show-current` must be the feature branch. Never create a worktree for this (see Working rules in CLAUDE.md).
2. Pick the newest prod snapshot: `ls -t backups/auto/*prod*.db | head -1`. If none exists, ask the owner to run `make snapshot-prod`.
3. Copy it into the session scratchpad as `prod-copy/garmin.db`. `DATA_DIR` is a folder and the app opens `<DATA_DIR>/garmin.db` (`src/lib/db/index.ts`), so the file name matters.
4. Start the server in the background from the main folder:

   ```bash
   DATA_DIR=<scratchpad>/prod-copy SYNC_INTERVAL_MINUTES=0 PORT=3010 npm run dev
   ```

   - `SYNC_INTERVAL_MINUTES=0` turns the background sync off, so the copy never requests a Garmin token (Garmin answers 429 when tokens are requested too often).
   - Migrations in `drizzle/` run when the DB opens, so this also tests a new migration against real data.

5. Check it answers: `curl -s -o /dev/null -w '%{http_code}' localhost:3010/login`. Expect 200 or 307.
6. Look at the changed pages, then stop the server and say what was and was not checked.

## Limits to state in the report

- The snapshot holds the database only. FIT files stay in the prod volume, so second-by-second charts and maps have no data.
- If `DASHBOARD_PASSWORD` is set in `.env`, pages redirect to `/login`. Never read or use that password. Ask the owner to log in, or report that the page could not be reached.
- The copy is disposable. Writes in the app (notes, plan edits) change only the copy.
