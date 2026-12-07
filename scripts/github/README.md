# GitHub scripts

Idempotent scripts that set up and fill the GitHub side of the beta roadmap. A second run changes nothing.

- `bootstrap.sh`: labels, milestones and the "RRC Beta" project (Task 5 of the beta plan).
- `create-issues.sh`: creates issues from reviewed drafts and links sub-issues to their epics (Task 8).

Both leave the machine, so run them only after the owner approves the exact batch.
