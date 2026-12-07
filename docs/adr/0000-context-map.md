---
status: accepted
date: 2026-12-07
decision-makers: owner
---

# 0000: Bounded context map

## Context and Problem

The app is one Next.js codebase with 15 tables and 18 API route groups. Moving it to a multi-user FastAPI backend one group at a time (ADR-0002) needs a shared answer to three questions: which part of the domain owns which tables and routes, in which order they move, and what the domain words mean. Every other ADR, backend package and `area:` label builds on that answer, so it is decision zero.

## Decision Outcome

The app splits into seven bounded contexts. Each becomes one backend package (ADR-0001) and one `area:` label on GitHub. This record keeps only what stays true while code moves: ownership, port order and vocabulary. A change to a context boundary is a new ADR that supersedes this one.

## Contexts

| Context      | Owns                                                                                                                | Tables today                                                                                      | Route groups                                                                                    | Port milestone                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `identity`   | Users, invites, sessions, roles, provider connections, per-user preferences                                         | `settings` (plus new users, sessions, invites)                                                    | `/api/login`, `/api/logout`, `/api/settings`                                                    | M2                                            |
| `ingestion`  | Getting data in from every provider: Garmin Personal API, file upload, COROS, later others; FIT storage and parsing | `activity_fit`, `sync_state`                                                                      | `/api/sync`, `/api/status`                                                                      | M3 (COROS in M6)                              |
| `activities` | Activities, notes, padel matches, metrics, load and zones, analysis, compare, best efforts                          | `activities`, `activity_notes`, `padel_matches`                                                   | `/api/activities`, `/api/compare`, `/api/analysis`                                              | M4                                            |
| `health`     | Daily health, normalized per provider                                                                               | `health_days`                                                                                     | `/api/health`                                                                                   | M4                                            |
| `training`   | Goals, plans, planned workouts, proposals, injuries and pain logs, fitness and trends, VDOT, FIT and `.ics` export  | `training_goals`, `training_plans`, `planned_workouts`, `plan_proposals`, `injuries`, `pain_logs` | `/api/plans`, `/api/workouts`, `/api/goals`, `/api/injuries`, `/api/proposals`, `/api/training` | M8 (`/api/training` fitness and trends in M4) |
| `coach`      | AI chat, activity feedback, insights, plan generation and reviews                                                   | `ai_insights`, `coach_threads`                                                                    | `/api/coach`, `/api/ai`                                                                         | M7                                            |
| `platform`   | Database, jobs, configuration, backups, feedback button, CI and deploy                                              | none of its own                                                                                   | `/api/backup`                                                                                   | M5 (retired)                                  |

Notes:

- `/api/training` serves fitness and trends, which M4 ports. Those issues carry `area:training` even though they land in M4.
- `/api/activities/[id]/insight` is AI-backed. It stays on Next behind the deny rule until the coach moves in M7.
- The `settings` keys owned by other contexts (`training.*`, `ai.*`) move to those contexts when they are ported. The rest (dashboard layout) stays in `identity` as per-user preferences.

## Relationships

```mermaid
flowchart LR
    providers[Providers] --> ingestion
    ingestion --> activities
    ingestion --> health
    activities --> training
    activities --> coach
    health --> coach
    training --> coach
```

`identity` sits under all of them: every aggregate carries `user_id`.

- `ingestion` talks to providers only through two ports, `ActivitySource` and `HealthSource`. Each provider is an adapter and the anti-corruption layer for that provider. Downstream contexts see only normalized activities and health days, keyed by `(user, provider, external_id)` and deduplicated across providers (start within ±2 min, duration within 5 %).
- `coach` reads from `activities`, `health` and `training` and never writes plan rows. It writes proposals that the user applies.
- Every aggregate root carries `user_id`. No context reads another user's rows.

## Port order

1. `identity`: M2.
2. `ingestion`: M3, then COROS in M6.
3. `activities`, `health`, and fitness and trends from `training`: M4.
4. `platform`: `/api/backup` is retired in M5.
5. `coach`: M7.
6. The rest of `training`: M8.

## Glossary

| Term                | Meaning                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Activity            | One recorded workout of one user, from one provider, deduplicated across providers.                                      |
| Provider            | A source of data: Garmin Personal API, file upload, COROS, later Suunto or intervals.icu.                                |
| Activity source     | The ingestion port that lists and fetches a user's activities from a provider.                                           |
| Provider connection | A user's credentials for one provider (an encrypted key or token), owned by `identity`.                                  |
| FIT stream          | The second-by-second data parsed from an activity's FIT file. Its `t` is wall-clock time and includes pauses.            |
| Health day          | One user's daily health values (sleep, HRV, resting HR, stress, weight), normalized per provider.                        |
| Training load       | The per-activity load that feeds fitness (CTL), fatigue (ATL) and form (TSB). ADR load-and-zones (M4) chooses the model. |
| Zone model          | How heart-rate or power zones are computed for a user: % of max HR, lactate threshold HR or HR reserve.                  |
| Goal                | A target event or objective with a date.                                                                                 |
| Plan                | A dated training plan towards a goal, made of weeks and planned workouts.                                                |
| Planned workout     | One scheduled session in a plan, exportable as FIT or `.ics`.                                                            |
| Proposal            | A change to a plan suggested by the coach. Only the user applies it.                                                     |
| Injury              | An injury with its pain logs, which plans and the coach take into account.                                               |
| Thread              | One conversation with the AI coach.                                                                                      |
| Insight             | AI feedback attached to an activity or a period.                                                                         |
| Sync run            | One pass of ingestion for one user and one provider.                                                                     |
