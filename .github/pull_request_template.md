<!-- The PR title becomes the commit on main, so write it as a Conventional Commit:
     feat(plan): ..., fix: ..., chore: ... Use "feat!:" or a "BREAKING CHANGE:" line for a breaking change. -->

## What and why

Closes #

## How I checked it

- [ ] `npm run check`
- [ ] Backend checks (ruff, pyright, pytest), once the backend exists
- [ ] Acceptance walked in the browser, with the evidence below (steps, signal query, screenshots)
- [ ] Looked at it in the running app (UI changes)

## Migrations and deploy notes

- [ ] No schema change, or the `drizzle/` migration was generated with `npm run db:generate`
- [ ] Nothing to do on deploy, or the steps are listed here:
