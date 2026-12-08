---
status: accepted
date: 2026-12-07
decision-makers: owner
---

# 0006: API contract between FastAPI and the Next.js frontend

## Context and Problem

The strangler fig moves each `/api/<group>` from a Next route handler to FastAPI + Pydantic v2, and Next `rewrites` forward the ported groups. The UI must not notice, so paths, JSON field names and the error shape stay identical. Today the contract is TypeScript only:

- `src/lib/contract/*` holds zod schemas and hand-written types. 16 of the 20 hook files in `src/hooks` import them, and 16 call `fetchJson` (`src/lib/api.ts`).
- `fetchJson` throws `ApiError`, which `retryUnless404`, `errorToast` and every mutation read.
- Every handler except `login` and `logout` answers errors through `route()` as `ApiErrorBody` `{error, code?, hint?}` (`src/app/api/_lib/http.ts`). `readBody` and `readQuery` answer 400 with `"<path>: <message>"` from the first zod issue.
- `src/lib/forms/*` builds the form schemas on top of the contract's zod shapes.
- Garmin already uses openapi-typescript 7.13 for types and openapi-fetch 0.17 for calls (`gen:api`).

Zod cannot run in Python, so a port needs one source of truth that both sides read.

## Considered Options

1. **Pydantic, then OpenAPI, then openapi-typescript types; hooks stay hand-written.** FastAPI writes the spec, committed as `openapi/rrc-api.json`. openapi-typescript generates the types. The hooks keep `fetchJson` and their cache logic.
2. **As 1, plus an openapi-fetch client wrapped to throw `ApiError`.** Paths and params get type checks too. openapi-fetch returns `{data, error}` instead of throwing, and its maintainers moved it to maintenance mode for 2026. openapi-typescript stays active.
3. **@hey-api/openapi-ts or Orval generating TanStack Query hooks.** Hey API is still 0.x with breaking minor releases, and Orval's default fetch client does not throw on 4xx/5xx. Either one means rewriting the hooks and their invalidation rules around generated code.

## Decision Outcome

Option 1. It keeps the generator the repo already runs and changes no runtime code in the browser. The throw path stays in `fetchJson`.

**Source of truth.** Pydantic models are the contract. A shared base model sets `alias_generator=to_camel` with `validate_by_name`, so the wire keeps camelCase (`startLocal`, `durationS`). Fields keep today's formats: `startLocal` stays a `str`, because a `datetime` would serialize with a `T`, and epoch ms stays an `int`.

**Migration per group.** In the PR that ports a group, `src/lib/contract/<group>.ts` re-exports aliases from the generated `components["schemas"]` and drops its hand-written types. Hook imports do not change. Unported groups keep their zod types. The generated file is `src/lib/contract/rrc-api.d.ts`, from a new `gen:rrc` script beside `gen:api`.

**Forms.** Zod stays in the browser for field-level messages and unit conversion. Pydantic is authoritative. Zod schemas that `lib/forms` uses survive the port, and the others go with their group.

**Drift check.** The CI `backend` job dumps `app.openapi()` with sorted keys to `openapi/rrc-api.json`, runs `gen:rrc`, and fails on `git diff --exit-code`. `tsc` in `npm run check` then catches a hook that reads a field the backend removed.

**Versioning.** No `/api/v1` prefix. Paths cannot change during the strangler, and the only client is this frontend, released from the same tag. Revisit if a native app or a third-party client appears.

**Error parity in M1.** The shape `{error, code?, hint?}` is fixed. One `ApiErrorBody` Pydantic model is declared as the default error response, and handlers drop `None` keys, so `{error}` stays `{error}`.

- `RequestValidationError` answers 400 `"<loc>: <msg>"` from the first error, with `body` or `query` dropped from `loc`.
- A domain exception carries status, code and hint.
- Starlette's `HTTPException` (unknown route 404, 405) answers `{error}`, not `{detail}`.
- Any other exception answers 500 `{"error": "Internal error"}`.

A parity fixture lists request, expected status and body for each case. A vitest runs it against the Next handlers and `fetchJson`, and a pytest against FastAPI, comparing the exact key set. Each port adds its own cases.

Deferred: the AI errors (busy 409, unknown 502, otherwise 503) to M7. The padel `errors` list, the workouts 422 and the per-form zod and Pydantic fixtures to M8.

## Consequences

- Good: one generator, no new runtime dependency, and hooks change only their type imports.
- Good: a backend field rename fails `tsc` in the PR that makes it.
- Bad: paths in hooks stay strings, so a wrong path fails at runtime, not in `tsc`.
- Bad: form rules exist twice, in zod and Pydantic, until the M8 fixtures compare them.
- Downloads (FIT, `.ics`), 204 DELETEs and the coach data stream stay outside the typed contract.
- To do: add `gen:rrc`, and add `src/lib/contract/rrc-api.d.ts` to `.prettierignore` and the ESLint ignores, as `src/lib/garmin/schema.d.ts` is.

## More Information

- openapi-typescript 2026 roadmap, discussion #2559 (2025-12-29): openapi-fetch and openapi-react-query move to maintenance mode. https://github.com/openapi-ts/openapi-typescript/discussions/2559
- npm registry, checked 2026-12-07: openapi-typescript 7.13.0, openapi-fetch 0.17.0, @hey-api/openapi-ts 0.99.0, orval 8.52.0.
- FastAPI docs, fetched 2026-12-07: Handling Errors https://fastapi.tiangolo.com/tutorial/handling-errors/, Separate OpenAPI Schemas https://fastapi.tiangolo.com/how-to/separate-openapi-schemas/
- Boundary plan, "Later" section: `docs/superpowers/plans/2026-11-08-frontend-backend-boundary.md`.
