---
status: accepted
date: 2026-12-28
decision-makers: owner
---

# 0010: Identity and login

## Context and Problem

Invited friends need their own accounts. Today `src/proxy.ts` checks an HMAC cookie derived from one `DASHBOARD_PASSWORD`, so everyone who signs in is the same person. Login moves to FastAPI in M2, while the Mac prod keeps running the Next app without FastAPI until M8.

## Considered Options

1. Server-side sessions in Postgres, issued by FastAPI. Next asks the api who the caller is.
2. A signed cookie (JWT) that Next and FastAPI both verify.
3. An auth library (fastapi-users, maintenance only) or a hosted identity provider.

## Decision Outcome

Option 1. A session can be revoked at once, and Next needs no signing key.

**Sessions.** The token is 32 random bytes. Postgres stores only its SHA-256, and a session lasts 30 days. The cookie is `rrc_sid`: HttpOnly, SameSite=Lax, and Secure when `X-Forwarded-Proto` is https. Passwords are hashed with argon2 through `pwdlib` and have at least 12 characters. Roles are `owner` and `member`.

**Accounts.** Accounts come from invites only. The owner creates the first user with a command in the api container. A provider connection is optional at signup, and the signup page links to Settings for the Garmin key.

**Invite and reset links.** One table holds both: the token is hashed, single use and expiring (invite 7 days, reset 24 hours). The owner creates a reset link and sends it to the friend. There is no email. A reset ends every session of that user.

**Login protection.** A write (POST, PUT, PATCH, DELETE) needs an `Origin` header whose host matches the public host, or it answers 403. Behind the Next rewrite the api sees that host only in `X-Forwarded-Host`, which it trusts because on the VPS only the web container can reach it. A browser cannot set that header across origins, since the api allows no CORS. Ten failed logins for one email in 15 minutes answer 429. The count is in memory, because one api process runs.

**Next side.** `src/proxy.ts` calls `GET /api/me` with the caller's cookie. If the api does not answer in time, the request gets 503 and is never let through. A member gets 404 on every `/api/*` path outside the list of ported paths.

**Two modes.** An empty `API_ORIGIN` means password mode: today's proxy, login and logout handlers and `DASHBOARD_PASSWORD`. A set value means user sessions. The value is inlined at build time through `env` in `next.config.ts` and drives both the rewrites and the proxy, so the two cannot disagree. Its default is empty.

**Mac prod.** It keeps getting every release until M8, built with an empty `API_ORIGIN`. Every ported group therefore keeps its Next handler until M8. This replaces the Mac prod paragraph of ADR-0004 and the line "ported handlers are deleted" in the beta plan.

**Rollback.** Coolify takes the compose file from `main` and the images from `RRC_VERSION`. `DASHBOARD_PASSWORD` and `AUTH_SECRET` stay set on the VPS, known only to the owner. Without them an image from before this change would let everyone in.

```mermaid
flowchart LR
  B[Browser] --> P[Next proxy] --> M["GET /api/me"] --> S[(sessions)]
```

## Consequences

- Every page request costs one call to the api. An api outage takes the whole app down on the VPS.
- Someone who knows a friend's email can block their login for 15 minutes.
- Each ported group has two implementations until M8, and the parity test (ADR-0002) keeps them aligned.
- Members see navigation entries whose data they cannot load until M5 hides them. No friend is invited before that.

## More Information

- Spike #67.
- OWASP cheat sheets, read 2026-12-28: [session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [forgot password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
- pwdlib, read 2026-12-28: https://pypi.org/project/pwdlib/
- Next.js rewrite order and `env`: `node_modules/next/dist/docs` (next 16.4.5).
