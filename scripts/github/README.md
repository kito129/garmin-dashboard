# GitHub scripts

Idempotent scripts that set up and fill the GitHub side of the beta roadmap. A second run changes nothing.

- `bootstrap.sh`: labels, milestones and the "RRC Beta" project (Task 5 of the beta plan).
- `node scripts/github/create-issues.mjs <drafts-dir> [--dry-run]`: creates issues from reviewed drafts, links sub-issues to their epics and turns "Blocked by" titles into issue numbers (Task 8).

Both leave the machine, so run them only after the owner approves the exact batch.
