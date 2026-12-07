> **Note (2026-12-07):** this research dates from 2026-11-18 and assumed one app instance per friend. The multi-user beta (`docs/superpowers/plans/2026-12-02-beta-roadmap-process.md`) supersedes that assumption and its tranche plan. The findings on COROS, Suunto, Zwift and cross-provider dedup still hold and feed the M3 activity-sources and M6 COROS spikes.

# Suunto, COROS and Zwift: integration proposal

## Context

The owner wants the dashboard to work for friends who train on Suunto, COROS or Zwift. Today the app speaks only to the Garmin Personal API, and all 204 activities in the local DB came from Garmin devices. The research question was which official API, MCP server or proven unofficial route exists for each brand. The output is a staged plan.

Assumption (not asked): one instance per athlete, as the app is today: one DB, one password, one Docker container per friend. A multi-user app would be a separate and much larger project.

## What the research found (Nov 2026)

|            | Official route                                                                                                    | Personal / self-hosted use                                                                                                                                                                                         | Data                                                                                                                                                                                                                   | Limits                                                                            | Verdict                                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **COROS**  | **Official MCP server** `mcp.coros.com/mcp` (regional `mcpeu`, `mcpus`, `mcpcn`), launched May 2026               | Yes: any COROS account. Discovery checked live: OAuth with **dynamic client registration** (`/connect/register`), PKCE S256, **device-code grant**, `offline_access`. Access token 30 days, refresh token 180 days | 34 tools: activity list and detail, laps, **FIT download** (`downloadActivityFitFiles`, `queryActivityFitFileDownloadUrls`), sleep, sleep HRV, resting HR, stress, recovery, training load, workouts and plans (write) | **50 FIT files per 24 h**, 5–10 per call; many health tools cover 7 days per call | **Build it.** Best route of the three                                                                                   |
| COROS      | Partner API (`api@coros.com`)                                                                                     | For established platforms; not for this                                                                                                                                                                            | FIT, health                                                                                                                                                                                                            |                                                                                   | Skip                                                                                                                    |
| **Suunto** | Cloud API via API Zone (OAuth + `Ocp-Apim-Subscription-Key`)                                                      | **Sources disagree.** Open Wearables: companies only, no personal use. googlarz/suunto-mcp: private users approved after 3–4 weeks                                                                                 | `/v3/workouts`, FIT export (named in the portal, endpoint not confirmed), `/247samples/*`, daily activity, sleep and recovery webhooks                                                                                 | Developer tier **10 calls/min, 200 calls/week**; webhooks need a public URL       | **Apply, don't build yet**                                                                                              |
| Suunto     | via intervals.icu (official Suunto partner)                                                                       | Personal API key, basic auth                                                                                                                                                                                       | Original FIT download, wellness                                                                                                                                                                                        | intervals.icu fair use                                                            | Fallback until Suunto answers. Suunto _activity_ import into intervals.icu is unverified (wellness import is confirmed) |
| **Zwift**  | **No public data API.** The Zwift Training API is for partners pushing workouts in (intervals.icu, TrainingPeaks) | —                                                                                                                                                                                                                  | —                                                                                                                                                                                                                      | —                                                                                 | **No direct adapter**                                                                                                   |
| Zwift      | Official uploads from Zwift to Garmin Connect, COROS (COROS app → 3rd Party Apps → Zwift), Strava, intervals.icu  | Yes                                                                                                                                                                                                                | Original FIT                                                                                                                                                                                                           | Garmin uploads sometimes fail (forum reports); no retroactive sync                | Friends link Zwift to their watch platform, and the rides arrive through that adapter                                   |

Unofficial options I would not build on (listed for completeness):

- Suunto: `tajchert/suuntool` uses the mobile app's private backend with email and password and reverse-engineered request signing. Its README says it may breach Suunto's terms.
- COROS: `cygnusb/coros-mcp` and `xballoy/coros-api` use the unofficial Training Hub API. Its own author now points to the official MCP.
- Zwift: `zwift-mobile-api`, `zwift-client` and `noerdk/zwift-api` store the Zwift password and call undocumented endpoints. The npm package is about 10 years old.

## Constraints from the code

From the codebase map:

- **`activities.id` is the Garmin activityId.** It is the integer PK, and `activity_fit`, `activity_notes`, `padel_matches`, `planned_workouts`, `pain_logs` and the goals tables all reference it. There is no provider column.
- **`activities.raw` and `health_days.raw` hold Garmin JSON.** `queries/health.ts` reads Garmin field names (`bodyBattery`, `sleepScores.overall`, ...), and `queries/activity-view.ts` and `ai/context/activity.ts` read `raw.trainingEffectLabel` and `raw.description`.
- **`src/lib/sync/run.ts` hardcodes the Garmin pipeline.** The seams `FetchPage`, `HealthFetcher` and `Download` are already injectable.
- **FIT parsing is already source-agnostic.** `src/lib/fit/parse.ts` uses `@garmin/fitsdk` and standard messages only. `parseFit` returns `sport`, but sync ignores it. Running dynamics and `timeInZone` will be missing on other brands.
- **`sportFromTypeKey` in `src/lib/metrics/sport.ts`** has keyword regexes that already match FIT sport enums (`running`, `cycling`).
- **There is no FIT upload of any kind yet.**
- **`GARMIN_API_KEY` is required at startup.** A COROS-only friend would have no Garmin key.

## Plan

Work starts on a fresh `feat/multi-provider` branch from `main`, after the `refactor` branch (T4 still pending, many uncommitted files) has landed. Each tranche ends with `npm run check` and its own verification. Use the `db-migration` skill for schema edits and `tranche-step` to continue between tranches.

### T0: provider-agnostic base (needed by every route)

- Schema: add `activities.provider` (text, default `'garmin'`) and `activities.external_id` (text), with a unique index on `(provider, external_id)`. Backfill existing rows with `external_id = id`.
- Keep `id` as the integer PK, so no FK has to move. Garmin rows keep `id = activityId`. Rows from other providers get ids from a **negative range** (`min(id, 0) - 1`), so they can never collide with future Garmin ids. Change upserts to key on `(provider, external_id)`.
- Build an activity row from the FIT session: new `activityRowFromFit(parsed)` next to `parseFit`, giving start, duration, distance, average and max HR, power, sport via `sportFromTypeKey(session.sport)`, and `typeKey` from the FIT sport and sub-sport. Map Zwift's `virtual_activity` sub-sport to `virtual_ride` or `virtual_run`.
- Cross-provider dedup: a new activity whose start is within ±2 min of an existing one, with duration within 5 %, is linked rather than inserted. The first source wins, and the FIT with more records replaces a thinner one.
- Make `GARMIN_API_KEY` optional, so the scheduler runs only the configured providers.
- Make sure the Garmin-only `raw` reads (`trainingEffectLabel`, `description`) tolerate null.
- **Verify:** migration test on `createDb(":memory:")`; unit tests for `activityRowFromFit` against a Garmin FIT in `data/fit`; dedup tests; run the `run-prod-copy` skill and check that the 204 existing activities render unchanged.

### T1: manual FIT upload (covers all three brands today)

- `POST /api/activities/import`, multipart: `.fit` or `.zip`, via the existing `extractFit`. It saves to `DATA_DIR/fit/{id}.fit`, writes `activity_fit`, and sets `provider = 'upload'` with `external_id` set to a hash of the file.
- An "Import FIT" button on the activities page, through a TanStack Query hook in `src/hooks`, following the boundary rule that the HTTP API is the only path from browser to server.
- Covers Zwift (download one FIT from the Zwift activity feed), Suunto (export from the Suunto app) and COROS (export from Training Hub) with no API dependency.
- **Verify:** route test with a sample FIT; upload the same file twice and get one row; upload a Garmin FIT already in the DB and see it deduped.

### T2: COROS through the official MCP server

- Start with a spike (half a day): register a client through `/connect/register`, run the device-code flow, call `querySportRecords` and `downloadActivityFitFiles`, and note the response shape (URL or base64), the history depth and the error codes. Confirm that the terms allow a self-hosted client, since the docs only mention ChatGPT, Claude and Cursor. **Stop and report if registration is refused.**
- Use the `@modelcontextprotocol/sdk` client with Streamable HTTP. Store tokens in `sync_state` (`coros_token`, `coros_refresh`, `coros_client`) the way `garmin_token` is stored today, and refresh before the 30-day expiry. Add a settings card with "Connect COROS" that shows the device code and the verification URL. That flow needs no public redirect URL, which suits self-hosting.
- `src/lib/sync/coros.ts`: page through `querySportRecords` into rows with `fitStatus: 'pending'`. The existing `syncPendingFits` loop drains them through a COROS `Download`, capped at **45 files per 24 h**, with the counter kept in `sync_state`. Say so in the UI: a backfill of 300 activities takes about 7 days.
- Health in T3.
- **Verify:** unit tests with a fake MCP transport; one real end-to-end run on a friend's account (with their consent) on a prod copy.

### T3: normalized health

- `health_days` gets a `provider` column, with the PK becoming `(provider, kind, date)`. Add one normalized view per day: resting HR, HRV, sleep seconds, sleep score, steps, stress. `queries/health.ts` reads the view, and Garmin-only cards (body battery, pulse ox) hide when there is no data.
- COROS fetchers use the health tools (`querySleepOverview`, `querySleepHrv`, `queryRestingHeartRate`, `queryDailyHealthData`, `queryStressLevel`), in 7-day windows.
- **Verify:** `health.test` cases for Garmin-shaped and COROS-shaped rows; health pages on a prod copy unchanged for Garmin.

### T4: Suunto, gated on access

- **Owner action now:** apply at the Suunto Partners page ("Suunto Cloud API") or partners@suunto.com, describing a self-hosted personal dashboard. Expect an answer in 2–4 weeks.
- If approved: OAuth (`cloudapi-oauth.suunto.com`) with a localhost callback, the `Ocp-Apim-Subscription-Key` header, polling `/v3/workouts` and FIT export, and `/247samples` for health. The budget is 200 calls per week, so a backfill must spread over weeks or wait for a higher tier.
- One subscription key is shared by every instance that uses it, so friends' instances would draw on the same weekly budget.
- If refused, **T4-alt: intervals.icu adapter.** Use a personal API key with basic auth (`API_KEY:<key>`), list activities with `oldest`/`newest`, and download the original FIT. The friend links Suunto to intervals.icu. The spike must first confirm that intervals.icu imports Suunto _activities_ and not only wellness. The same adapter would also pick up Zwift, Wahoo and Polar.

### Zwift: no adapter

- Each friend links Zwift to their watch platform: Garmin Connect, where Zwift rides arrive through the Garmin adapter as a FIT, or the COROS app (Zwift data sync), where they arrive through T2. Missed rides go through T1 upload.
- The only Zwift-specific code is the `virtual_*` sport labels from T0.

## Order and size

T0 → T1 is the useful minimum: every friend can import any brand by hand. T2 is the first automatic non-Garmin source. T3 is needed before a COROS-only friend sees health pages. T4 waits on Suunto's answer. Rough sizes: T0 large (schema and sync), T1 small, T2 medium plus spike, T3 medium, T4 medium.

## Verification overall

- `npm run check` after every step; a migration test in T0 and T3.
- `run-prod-copy` after T0 and T3, so that Garmin data, charts and the AI coach context are unchanged.
- One real COROS account through T2 before calling it done.

## Sources

Official, primary:

- COROS MCP: https://github.com/coroslab/COROS-MCP (tools, FIT quota) and https://support.coros.com/hc/en-us/articles/50841795180948-Connect-Your-COROS-to-AI
- COROS MCP OAuth discovery, fetched live on 2026-11-18: `https://mcp.coros.com/.well-known/oauth-protected-resource` and `https://mcpeu.coros.com/.well-known/oauth-authorization-server`
- COROS Partner API: https://support.coros.com/hc/en-us/articles/53181766856724-Partner-API-Access
- Suunto API Zone: https://apizone.suunto.com/apis, https://apizone.suunto.com/faq
- intervals.icu API: https://www.intervals.icu/features/open-api/ and https://forum.intervals.icu/t/intervals-icu-api-integration-cookbook/80090
- Zwift connections: https://support.zwift.com/en_us/linking-zwift-to-another-platform-SypU0LdVr

Secondary:

- the5krunner on the COROS MCP launch (2026-05-13): https://the5krunner.com/2026/05/13/coros-mcp-ai-data/
- Open Wearables Suunto guide (endpoints, rate limits, "no personal use"): https://openwearables.io/docs/providers/suunto-api-integration
- googlarz/suunto-mcp ("private users get access, 3–4 weeks"): https://glama.ai/mcp/servers/googlarz/suunto-mcp
- intervals.icu Zwift integration: https://zwiftinsider.com/intervals-integration/

Unofficial: https://github.com/tajchert/suuntool, https://github.com/cygnusb/coros-mcp, https://github.com/xballoy/coros-api, https://github.com/Ogadai/zwift-mobile-api, https://github.com/noerdk/zwift-api
