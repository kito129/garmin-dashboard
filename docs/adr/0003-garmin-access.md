---
status: accepted
date: 2026-12-02
decision-makers: owner
---

# 0003: Garmin access for many users

## Context and Problem

Today the app reads one Garmin account with a Personal API key from `.env`. The beta has about 50 friends. Garmin's Personal API FAQ says it is "not intended for commercial applications serving multiple end users", and secondary sources quote its terms as "used only by you … for your own use". The sanctioned route, the Developer Program Starter tier (reopened 2026-10-21), is free but push-only, has no history backfill, and needs a public site, a privacy policy and an AI transparency statement.

## Considered Options

1. A Personal API key per friend, entered at signup.
2. The Developer Program Starter tier (OAuth PKCE, push webhooks).
3. File upload only, with no Garmin API for friends.

## Decision Outcome

Option 1, chosen by the owner, with a spike on option 2 in January 2027:

- Each user enters their own Personal API key at signup. It is stored encrypted, and tokens are cached per user for about 23 h.
- Polling is staggered across users, with per-user and global backoff on 429.
- Garmin access is one adapter behind the ingestion ports `ActivitySource` and `HealthSource`. File upload and COROS are other adapters, and a Garmin OAuth/push adapter can replace the Personal one without touching the downstream contexts.
- No IP rotation, proxies or other measures to hide multi-user access from Garmin.

## Consequences

- The terms risk stays: Garmin can revoke keys. The January spike "Garmin Developer Program Starter: feasibility for the beta (January 2027)" produces the ADR that supersedes or confirms this one. It also covers the Training and Courses APIs, which would push planned workouts to the watch.
- Keys expire after 30, 90 or 180 days or one year, so the app needs an in-app reminder before expiry.
- Users without Garmin, or with history Garmin does not return, use file upload (FIT, zip, the Strava archive, the Garmin export).

## More Information

- Garmin Personal API FAQ (read 2026-12-02): https://developer.garmin.com/gc-developer-program/personal/personal-faq/
- Garmin program overview (read 2026-12-02): https://developer.garmin.com/gc-developer-program/overview
- DC Rainmaker on the program relaunch (2026-10-21): https://www.dcrainmaker.com/2026/10/garmin-connect-api-revamps-connect-developer.html
- Research of 2026-12-02 in `docs/superpowers/plans/2026-12-02-beta-roadmap-process.md`.
