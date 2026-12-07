---
status: proposed
date: 2026-12-07
decision-makers: owner
---

# 0006: API contract between FastAPI and the Next.js frontend

## Context and Problem

The strangler fig moves each `/api/<group>` from a Next route handler to FastAPI + Pydantic v2, and Next `rewrites` forward the ported groups. The UI must not notice, so paths, JSON field names and the error shape stay identical. Today the contract is TypeScript only:

- `src/lib/contract/*` holds zod schemas and hand-written types. 15 of the 19 files in `src/hooks` import them, and 16 hook files call `fetchJson` (`src/lib/api.ts`).
- `fetchJson` throws `ApiError`, which `retryUnless404`, `errorToast` and every mutation read. For the padel 400 it joins the `errors` list.
- Every handler except `login` and `logout` answers errors through `route()` as `ApiErrorBody` `{error, code?, hint?}` (`src/app/api/_lib/http.ts`). `readBody` and `readQuery` answer 400 with `"<path>: <message>"` from the first zod issue. `requireId` answers 404 `"Not found"`.
- `src/lib/forms/*` builds the form schemas on top of the contract's zod shapes (`goalForm` pipes into `goalInput.shape`).
- Garmin already uses openapi-typescript 7.13 for types and openapi-fetch 0.17 for calls (`gen:api`, `src/lib/garmin/client.ts`).

Zod cannot run in Python, so a port needs one source of truth that both sides read.

## Considered Options

1. **Pydantic → OpenAPI → openapi-typescript types, hooks stay hand-written.** FastAPI writes the spec, which is committed as `openapi/rrc-api.json`. openapi-typescript generates the types. The hooks keep `fetchJson` and their cache logic.
2. **As 1, plus an openapi-fetch client wrapped so that it throws `ApiError`.** Paths and params get type checks too. openapi-fetch returns `{data, error}` instead of throwing, so it needs a wrapper. Its maintainers moved it to maintenance mode for 2026, while openapi-typescript stays active.
3. **@hey-api/openapi-ts or Orval generating TanStack Query hooks.** FastAPI's docs point to Hey API. Hey API is at 0.99.0 and still 0.x, with breaking minor releases. Orval is at 8.52.0, and its default fetch client does not throw on 4xx/5xx. Either one means rewriting the 16 hooks and their invalidation rules (`invalidatePlanning`, `removeQueries` after a delete) around generated code.

## Decision Outcome

Proposed: option 1. It keeps the generator the repo already runs and changes no runtime code in the browser. The throw path stays in `fetchJson`.

**Source of truth.** Pydantic models are the contract. A shared base model sets `alias_generator=to_camel` with `populate_by_name` (`validate_by_name` in Pydantic 2.11+), so the wire keeps camelCase (`startLocal`, `durationS`). Fields keep today's formats. `startLocal` stays a `str`, because a `datetime` would serialize with a `T`, and epoch ms stays an `int`. FastAPI keeps its default `separate_input_output_schemas`.

**Migration per group.** In the PR that ports a group, `src/lib/contract/<group>.ts` re-exports aliases from the generated `components["schemas"]` and drops its hand-written types. Hook imports do not change. Unported groups keep their zod types. The generated file is `src/lib/contract/rrc-api.d.ts`, from a new `gen:rrc` script beside `gen:api`.

**Forms.** Zod stays in the browser for field-level messages and unit conversion. Pydantic is authoritative. Zod schemas that `lib/forms` uses survive the port; the others are deleted with their group. One JSON file of valid and invalid bodies per form input (goal, plan, workout, padel) runs in vitest against zod and in pytest against Pydantic. Both must accept and reject the same cases. Messages may differ, because the form validates before the server sees the body.

**Drift check.** CI dumps `app.openapi()` with sorted keys to `openapi/rrc-api.json`, runs `gen:rrc`, and fails on `git diff --exit-code`. `tsc` in `npm run check` then catches a hook that reads a field the backend removed.

**Versioning.** No `/api/v1` prefix. Paths cannot change during the strangler, and the only client is this frontend, released from the same tag. The PWA runs the same bundle. Revisit if a native app or a third-party client appears.

**Error parity.** One `ApiErrorBody` Pydantic model `{error, code?, hint?, errors?}`, declared as the default error response so the generated types know it. Handlers build the dict without `None` keys, so `{error}` stays `{error}`.

- `RequestValidationError` answers 400 `"<loc>: <msg>"` from the first error, with `body` or `query` dropped from `loc`. A `loc` starting with `path` answers 404 `"Not found"`, as `requireId` does.
- A domain exception with status, code and hint replaces `HttpError`, `badRequest`, `notFound` and `busy`. AI errors keep `aiErrorResponse`'s mapping: busy 409, unknown 502, otherwise 503.
- The padel 400 stays `{error: "Invalid score", errors: [...]}` through the same model.
- Starlette's `HTTPException` (unknown route 404, 405) answers `{error}`, not `{detail}`. Any other exception answers 500 `{"error": "Internal error"}`.
- 422 stays a domain status (`workouts/[id]/fit`: a watch cannot follow the workout), never a validation status.

A parity fixture lists request and expected status and body for each case above. A vitest runs it against the Next handlers and `fetchJson`, and a pytest against FastAPI, comparing the exact key set.

**operationId.** `generate_unique_id_function` returns `{tag}_{name}` (`goals_create_goal`), with the bare function name for an untagged route. FastAPI's example `route.tags[0]` raises on an untagged route. With openapi-typescript the id only names the `operations` keys.

### Owner choices

1. Option 1, or option 2 for typed paths at the cost of a client in maintenance mode.
2. Validation errors on 400 as today (proposed), or FastAPI's 422 with the UI accepting both.
3. Formalize the padel `errors` list in `ApiErrorBody`, or fold it into `error` and drop the special case in `fetchJson`.

## Consequences

- Good: one generator, no new runtime dependency, and hooks change only their type imports.
- Good: a backend field rename fails `tsc` in the PR that makes it.
- Bad: paths in hooks stay strings, so a wrong path fails at runtime, not in `tsc`. Option 2 would catch it.
- Bad: form rules exist twice, in zod and Pydantic. The shared fixtures catch a divergence only for the cases they list.
- Downloads (FIT, `.ics`), 204 DELETEs and the coach data stream stay outside the typed contract. The chat stream format belongs to the AI coach port.
- To do: add `gen:rrc`, and add `src/lib/contract/rrc-api.d.ts` to `.prettierignore` and the ESLint ignores, as `src/lib/garmin/schema.d.ts` is. `openapi/` is already ignored by Prettier.

## More Information

- openapi-typescript 2026 roadmap, discussion #2559 (2025-12-29): openapi-fetch and openapi-react-query move to maintenance mode. https://github.com/openapi-ts/openapi-typescript/discussions/2559
- npm registry, checked 2026-12-07: openapi-typescript 7.13.0 and openapi-fetch 0.17.0 (2026-06-15), @hey-api/openapi-ts 0.99.0 (2026-09-30), orval 8.52.0 (2026-12-05).
- "Which OpenAPI codegen should you choose?", nyaomaru, dev.to (2026-05-20): Orval's fetch client does not throw on errors; Hey API output is lighter. https://dev.to/nyaomaru/which-openapi-codegen-should-you-choose-openapi-typescript-vs-hey-api-vs-orval-vs-kubb-100p
- FastAPI docs, fetched 2026-12-07 (undated): Generating SDKs (`generate_unique_id_function`, Hey API), Handling Errors (Starlette `HTTPException`, `RequestValidationError`), Separate OpenAPI Schemas (FastAPI 0.102.0). https://fastapi.tiangolo.com/advanced/generate-clients/ https://fastapi.tiangolo.com/tutorial/handling-errors/ https://fastapi.tiangolo.com/how-to/separate-openapi-schemas/
- Boundary plan, "Later" section: `docs/superpowers/plans/2026-11-08-frontend-backend-boundary.md`.
