---
status: proposed
date: 2026-12-07
decision-makers: owner
---

# 0008: Testing and verification

## Context and Problem

There are 120 vitest files, all running in the node environment: unit tests and route tests that call handlers directly. Nothing boots the app in CI, and nothing tests it in a browser. Click-throughs are ad hoc, done by the owner or once by Claude in Chrome. Agents will now implement most issues, and the owner wants each feature checked in the browser, against logs and in prod before it counts as done. The repo is private on GitHub Free, with 2,000 Actions minutes a month.

## Considered Options

1. Unit and integration tests, plus a small Playwright smoke suite, plus Claude in Chrome acceptance per feature.
2. Unit and integration tests plus Claude in Chrome only.
3. A full e2e suite covering every page.

## Decision Outcome

Option 1, the owner's choice of 2026-12-03:

| Layer                     | Tool                                                                                 | When                                                            |
| ------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Unit, written first (TDD) | vitest, pytest                                                                       | Every change                                                    |
| API integration           | pytest against a real Postgres                                                       | Every backend change                                            |
| Contract drift            | OpenAPI dump and regenerated TS client (ADR-0006)                                    | Every backend change                                            |
| Parity                    | same fixtures, same JSON as the Next handler (ADR-0002)                              | Every port                                                      |
| Smoke                     | Playwright on the critical journeys: login, import, activity page, coach             | CI on pull requests; after each deploy against prod as `tester` |
| Acceptance                | Claude in Chrome walks the issue's Given/When/Then and one neighbouring journey      | Every feature, locally                                          |
| Release check             | `verify-release` skill: smoke, each issue's Verification, no new errors since deploy | Every release                                                   |

Playwright smoke requests carry `X-Synthetic: 1`, so telemetry can filter them out. The prod check logs in as `tester`, an account holding a refreshable copy of the owner's data with no provider connection.

**CI budget:**

- The observability stack sits in an `observability` Compose profile that local `.env` turns on (`COMPOSE_PROFILES`). CI runs plain `docker compose up` with `OTEL_SDK_DISABLED=true`, so it never starts it (profiles can only add services, ADR-0005).
- The Playwright smoke runs on pull requests only, with path filters, not on every push to `main`.
- The minutes used are checked after the first month.

## Consequences

- No component-test setup and no visual regression tests until a bug calls for them.
- The smoke suite stays small (under about 10 journeys). A journey is added when a regression escapes to prod.
- An issue closes at merge. A regression that the release check finds becomes a new `type:bug` issue.

## More Information

- The feature loop and Definitions of Done in `docs/process.md`.
- Owner decisions of 2026-12-03 in `docs/superpowers/plans/2026-12-02-beta-roadmap-process.md`.
