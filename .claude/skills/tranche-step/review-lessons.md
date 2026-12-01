# Review lessons

Findings that reviews of the boundary refactor (2026-11) caught more than once. Give implementers and reviewers the sections their task touches.

## TanStack Query

- `placeholderData: keepPreviousData` keeps the old data while a new key loads, and `isPending` is false during that time. Gate "settled" logic on `isPlaceholderData`.
- Every observer with `refetchInterval` runs its own timer. Don't attach a polling query to a second component; read the cache with polling off instead.
- In a hook's `onSuccess`, write `void queryClient.invalidateQueries(...)`. Returning the promise keeps the mutation pending until the refetch ends.
- Per-call callbacks in `mutate(vars, { onSuccess })` are skipped once the component unmounts. Put cache work in the hook and keep only UI effects (toast, navigation) per call.
- The global `staleTime` (60 s in `providers.tsx`) can hand a remounted component stale data. For data that seeds one-shot state, such as the messages that start `useChat`, use `staleTime: 0` and `gcTime: 0`.

## react-hook-form with zod 4

- `.transform().pipe(contract)` on the whole form reports issues on contract paths, not on form fields, so the form shows nothing. Pipe each field, or use `superRefine` with a path map that maps same-named keys to themselves before falling back to root.
- Root errors appear only after a submit. Never leave a submit button disabled while the only error is a root error or one on an untouched field.
- Human error messages belong in the contract schema (zod 4 `{ error }`), never in a client copy of the schema.
- The shadcn `Button` has no default `type`, so inside a form it submits. Give every non-submit button `type="button"`, but never put `type` on an `asChild` link.
- Put the `<form>` inside the portalled `DialogContent`, not around the dialog.

## Moving a computation to the server

- The numbers must match the old client result exactly. Check warm-up series that need the full history, days with a zero value, inclusive versus exclusive date bounds, and `Map` values (JSON needs a `Record`).
- Compute date ranges from a `today` string (`todayLocal()` on the server, or the client's `today`) with the helpers in `src/lib/dates.ts` (`addDays`, `addMonths`, `daysBetween`), never from `new Date().toISOString()`.
- Verify on the prod copy by recomputing the old numbers (see the `run-prod-copy` skill).
