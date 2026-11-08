---
name: tranche-step
description: Use when continuing an approved multi-milestone plan, such as the plan v2 tranches (M1 to M10), where work is delivered in tranches and stops after each one.
---

# Deliver one tranche of an approved plan

The owner approves a plan once and then wants delivery in tranches, with a stop after each. The commit rules live in CLAUDE.md (Working rules). This skill only adds the loop around them.

## Steps

1. Find the state. Read the approved plan file named in the project memory (for plan v2, `project-plan-v2`), then `git log --oneline -15` and `git status`. Do not restart a milestone that is already committed.
2. Say which milestones this tranche covers and give each a verification, as a short list: `M4 goals vs past editions -> verify: test X passes, page Y shows Z`.
3. For each milestone, in order:
   - Write the failing test first when the logic is a pure function (`lib/metrics`, `lib/training`, `lib/queries`).
   - Write the least code that passes. No extras from later milestones.
   - Run `npm run check`, then commit following CLAUDE.md.
4. At the end of the tranche, run `/code-review` on the tranche diff and fix what it confirms, each fix in its own commit.
5. Check the result in the app with the `run-prod-copy` skill.
6. Update the project memory file with what is done, what was not verified, and the next tranche. Keep decisions the owner made.
7. Stop. Report in Italian: milestones done, test count, what was checked in the app, known gaps. Wait for the owner before starting the next tranche.

## Do not

- Push, open a PR or start the next tranche without being asked.
- Change a decision recorded in the plan or memory. If it looks wrong, ask.
