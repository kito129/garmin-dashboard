---
name: tranche-step
description: Use when continuing an approved multi-milestone plan, such as the plan v2 tranches (M1 to M10), where work is delivered in tranches and stops after each one.
---

# Deliver one tranche of an approved plan

The owner approves a plan once and then wants delivery in tranches, with a stop after each. The commit rules live in CLAUDE.md (Working rules). This skill only adds the loop around them.

## Steps

1. Find the state. Read the approved plan file named in the project memory (for plan v2, `project-plan-v2`), then `git log --oneline -15` and `git status`. If the plan has an SDD ledger under `.superpowers/sdd/<plan>/progress.md`, read it too. Do not restart a milestone that is already committed.
2. If the tranche's section in the plan is only an outline, detail it before writing code:
   - Send fresh Explore agents over the current code that the tranche touches, then write the tasks into the plan.
   - Have two Plan agents review the draft. One checks correctness against the code and the libraries, the other checks scope and KISS.
   - When they disagree on scope, ask the owner with AskUserQuestion. Offer both options and recommend the simpler one.
   - Fold the fixes in, commit the plan, then execute.
3. Say which milestones this tranche covers and give each a verification, as a short list: `M4 goals vs past editions -> verify: test X passes, page Y shows Z`.
4. Execute with `superpowers:subagent-driven-development`, one implementer and one reviewer per task:
   - Implementers write the failing test first when the logic is a pure function (`lib/metrics`, `lib/training`, `lib/queries`), then the least code that passes. No extras from later milestones.
   - Every brief says that the branch must be the plan's branch before each commit and that the implementer stops and reports if it is not. Other sessions switch branches in this folder.
   - Include the relevant sections of [review-lessons.md](review-lessons.md) in implementer and reviewer briefs.
   - When `task-brief` extracts the last task of a section, it can carry the following sections along. Cut the brief at the next `####` or `###` heading.
   - When a review finds Important issues, run a fix round and review the fix.
5. At the end of the tranche, run one final review of the whole tranche diff (with review-lessons.md in its brief), then one fix wave for what it confirms. Record what it leaves as accepted in the ledger.
6. Check the result in the app with the `run-prod-copy` skill.
7. Mark the tranche done in the plan with a status line: commits, test count, checks run, what was verified and what was not. Update the ledger and the project memory file (what is done, what is unverified, the next tranche). Keep decisions the owner made.
8. Stop. Report in Italian: milestones done, test count, what was checked in the app, known gaps. Wait for the owner before starting the next tranche.

## GitHub milestones (beta roadmap)

For a milestone of the beta roadmap (`docs/roadmap.md`), the milestone is the tranche and GitHub holds the progress:

- Step 2 writes agent-ready sub-issues under the milestone's epic instead of plan sections. The same Explore agents and two Plan reviews apply, and the owner approves the batch before `node scripts/github/create-issues.mjs <drafts-dir> [--dry-run]` creates it.
- Step 4 delivers each sub-issue with `issue-to-pr`, one branch and one pull request per issue.
- Steps 7 and 8 report from the epic's sub-issue list instead of a plan status line and ledger.

The plan-file and ledger path above stays for plans that live in `docs/superpowers/plans/`.

## Commits during a tranche

- Gate the commit on `npm run check` itself: `npm run check && git commit ...`. Never run `npm run check; echo $?` and then commit in a separate `&&` chain. That once committed with a failing check.
- The SDD ledger under `.superpowers/` is excluded through `.git/info/exclude`, but `format:check` still scans it. Run `npx prettier --write .superpowers` before `npm run check`.
- If the `.superpowers` workspace is wiped, rebuild the ledger from `git log` and the plan's status lines.

## Do not

- Push, open a PR or start the next tranche without being asked.
- Change a decision recorded in the plan or memory. If it looks wrong, ask.
