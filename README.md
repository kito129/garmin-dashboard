<p align="center"><img src="public/brand/rrc-logo.jpg" alt="Risotto Racing Club" width="360"></p>

# Risotto Racing Coach

A self-hosted dashboard for your Garmin training and health data. It runs on your own machine or
server, syncs from the **Garmin Connect Personal API**, and keeps everything in a local SQLite
database, so pages load instantly and Garmin is only asked for what changed.

- **Dashboard**: a widget grid you can rearrange, resize, add to and remove from. The layout is
  saved on the server, so it is the same on every device.
- **Activities**: every activity in one sortable, filterable table. Filter by sport, date or text,
  pick the columns, see totals, and tick activities to compare them.
- **Activity detail**: route map, stacked charts for pace or speed, heart rate, power, cadence and
  elevation (by distance or moving time), splits, laps, HR and power zones, running dynamics and
  best efforts.
- **Compare**: up to 3 activities side by side, with deltas, overlaid data, routes, zones and
  split-by-split pace. "Compare with similar" finds earlier runs or rides of the same route.
- **Trends**: weekly or monthly volume by sport, fitness, fatigue and form (CTL, ATL, TSB), a
  training calendar, and running best-effort progression.
- **Health**: sleep stages and score, HRV against your baseline, resting and intraday heart rate,
  stress, Body Battery, steps, intensity minutes, respiration, SpO₂ and weight.
- **AI coach** (optional): a model running locally through [Ollama](https://ollama.com). See
  **AI coach** below.

## What you need

1. A **Garmin Connect Personal API key**. On Garmin Connect (web), open your account settings, go
   to the **Personal API Key** page, create a key and choose how long it lasts (30 days to 1 year).
   Garmin shows the key **only once**. Garmin emails you about a week before it expires.
2. Either **Docker** (recommended for a server or NAS), or **Node.js 24+** to run it directly.

## Shortcuts

`make` lists every command. The most used:

| Command                    | What it does                                                          |
| -------------------------- | --------------------------------------------------------------------- |
| `make up` / `make down`    | Build and start, or stop, the production container (`:3000`).        |
| `make restart`             | Recreate it, for example after editing `.env`.                        |
| `make logs` / `make ps`    | Follow the logs, or show status and health.                           |
| `make backup`              | Copy the database (activities, notes, scores, layout) to `./backups`. |
| `make dev-up` / `dev-down` | Development container with live reload (`:3001`).                     |
| `make dev` / `make check`  | Local dev server, or typecheck + lint + tests.                        |
| `make ai-model`            | Pull the AI coach model into Ollama (`AI_MODEL=...` to change).       |

## Run it with Docker

```bash
cp .env.example .env        # then set GARMIN_API_KEY and DASHBOARD_PASSWORD
docker compose up -d --build
```

Then open `http://<your-server>:3000`. The first sync starts about 10 seconds after boot. It reads
your whole history (activities, FIT files and health data), which takes a few minutes for a year
of data. After that it re-syncs every 30 minutes, and **Sync now** in the sidebar works any time.

Data lives in the `rrc-data` Docker volume. To keep it in a folder instead, change the volume in
`docker-compose.yml` to `./data:/data`; the folder must be writable by uid 1000.

To update, run `git pull && docker compose up -d --build`. The database is migrated automatically
on start.

## Run it locally (development)

```bash
npm install
cp .env.example .env        # set GARMIN_API_KEY
npm run smoke               # optional: checks the key against the real API
npm run sync                # first sync from the terminal (the app can do it too)
npm run dev                 # http://localhost:3000
```

### Develop inside Docker (live reload)

```bash
docker compose -f docker-compose.dev.yml up --build
```

This runs `next dev` in a container with the sources mounted from your machine. Saving a file
reloads the page at `http://localhost:3001`. It uses the local `./data` folder, so it shares data
with `npm run dev`, not with the production container, which can keep running on `:3000`.
`node_modules` and `.next` stay inside the container, because `better-sqlite3` is a native module
and the macOS build would not run on Linux. After changing `package.json`, restart the container;
it runs `npm install` on start.

## AI coach

The AI features run on a model served by [Ollama](https://ollama.com) on the same machine. They are
optional: without Ollama everything else works and the AI controls explain what is missing.

1. Install Ollama (the macOS app, or `brew install ollama`) and keep it up to date: newer models
   need recent versions.
2. Download a model with tool calling. The default is `gpt-oss:20b` (about 14 GB, fits a 24 GB Mac):

   ```bash
   make ai-model            # ollama pull gpt-oss:20b
   ```

3. Open **Settings > AI coach**: it shows whether Ollama answers, which models are installed and what
   each can do, and has a **Test** button. The first request after a while is slow because Ollama
   loads the model into memory.

Notes:

- The chat and training plans need a model with **tools** (gpt-oss, qwen3.x). Models without it,
  such as `gemma3`, can still write activity feedback.
- On a 24 GB machine keep one model loaded at a time and leave `OLLAMA_NUM_PARALLEL` at 1.
- **Ollama Cloud** models (`kimi-k2.6:cloud`, `deepseek-v4-flash:cloud`, `gpt-oss:120b-cloud`…) run on
  ollama.com through your local Ollama after `ollama signin`. They are refused unless you allow
  them in Settings, because your training data then leaves this machine.
- In Docker the app reaches the host's Ollama at `http://host.docker.internal:11434` (set in the
  compose files). Docker Desktop for Mac connects to Ollama's default `127.0.0.1` address. Only as a
  last resort set `OLLAMA_HOST=0.0.0.0` for Ollama: it then accepts unauthenticated requests, and
  your cloud account, from your whole network.

## Configuration

All settings are environment variables, read from `.env`:

| Variable                | Required | Purpose                                                                              |
| ----------------------- | -------- | ------------------------------------------------------------------------------------ |
| `GARMIN_API_KEY`        | yes      | Garmin Connect Personal API key.                                                     |
| `DASHBOARD_PASSWORD`    | no       | Asks for a password before showing anything. Set it whenever the app is on a network. |
| `AUTH_SECRET`           | no       | Change it to sign every browser out without changing the password.                  |
| `SYNC_INTERVAL_MINUTES` | no       | Background sync interval, default `30`. `0` turns automatic sync off.                |
| `DATA_DIR`              | no       | Folder for the database and FIT files, default `./data` (`/data` in Docker).         |
| `TZ`                    | no       | Time zone for "today" in health data. The compose file sets `Europe/Rome`.          |
| `OLLAMA_BASE_URL`       | no       | Ollama server for the AI coach, default `http://localhost:11434` (Docker: set by compose). |
| `AI_MODEL`              | no       | Default model, `gpt-oss:20b`. Settings can pick another installed one.              |
| `AI_NUM_CTX`            | no       | Model context window in tokens, default `16384`. Larger needs more memory.          |

## npm scripts

| Command                   | What it does                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `npm run dev`             | Development server.                                                                           |
| `npm run build` / `start` | Production build and server (Docker uses the standalone output).                              |
| `npm run sync`            | Sync from the terminal. `--full` re-reads everything, `--reparse` re-parses stored FIT files, `--fit-limit=N` caps downloads. |
| `npm run smoke`           | Check the Garmin API end to end: token, profile, activities, one FIT file.                    |
| `npm run ai:smoke`        | Write feedback for the latest activity with the configured model. Prints only, saves nothing. |
| `npm run check`           | Typecheck, lint and tests. Run it before committing.                                          |
| `npm run gen:api`         | Regenerate the TypeScript types from `openapi/garmin-personal.json`.                          |
| `npm run db:generate`     | Create a migration after changing `src/lib/db/schema.ts`.                                     |

## How it works

```text
Garmin Personal API ──► sync (src/lib/sync) ──► SQLite + FIT files (DATA_DIR)
                                                     │
                       Next.js server components & route handlers ──► browser
```

- **One Next.js app, no separate backend.** The API key never reaches the browser. Route handlers
  and server components read the local database.
- **Auth with Garmin.** The key is exchanged for a 24-hour access token. The token is cached in the
  database and renewed before it expires, because Garmin rate-limits the token endpoint.
- **What gets synced**:
  - Activities: the first sync reads the full history, later syncs the last 30 days, so renamed
    activities are picked up.
  - The original **FIT file** of each activity, kept on disk. It is the only source of
    second-by-second data (GPS, heart rate, power, running dynamics, laps).
  - Daily health data: summaries, sleep, HRV and weight.
- **Only one sync runs at a time.** A lease in the database guarantees it, even across processes.
- **Not available from Garmin's API**: VO₂ max, training status, readiness and race predictions.
  Fitness and fatigue are computed here from Garmin's per-activity training load.
- Imported activities whose archive contains a GPX instead of a FIT file have no detailed data.

### Project layout

| Path                     | Contents                                                              |
| ------------------------ | --------------------------------------------------------------------- |
| `src/app/(app)/`         | Pages: dashboard, activities, compare, trends, health, plan, coach, settings. |
| `src/app/api/`           | Route handlers. Shared request helpers are in `src/lib/http.ts`.      |
| `src/lib/garmin/`        | Typed API client (from the OpenAPI spec) and token handling.          |
| `src/lib/sync/`          | Activity, FIT and health sync, scheduler and lock.                    |
| `src/lib/fit/`           | FIT decoding into compact, column-oriented streams.                   |
| `src/lib/db/`, `queries/` | SQLite schema and the queries the pages and routes use.              |
| `src/lib/metrics/`       | Pure calculations: units, splits, zones, load, comparisons. Tested.   |
| `src/lib/training/`      | Training plans: builder, templates, FIT and calendar export.          |
| `src/lib/ai/`            | Ollama client, prompts, coach chat, activity feedback, plan generation. |
| `src/components/charts/` | ECharts wrappers shared by every chart.                               |
| `scripts/`               | `sync`, `smoke` and `ai-smoke` commands.                              |
| `drizzle/`               | Database migrations.                                                  |

Charts follow a fixed palette whose colors were validated for color-vision deficiencies. Sports
keep the same color everywhere, and color never carries meaning alone: there is always a label,
an icon or a legend.

## Privacy and security

- Your data stays on your server. Nothing is sent anywhere except requests to Garmin, and to
  ollama.com only if you allow Ollama Cloud models for the AI coach.
- Map tiles come from OpenFreeMap: the browser downloads the map around your routes, but the
  routes themselves are not sent.
- `.env`, the database and FIT files are excluded from git and from the Docker image.
- With `DASHBOARD_PASSWORD` set, every page and API route requires a sign-in. Sessions use an
  HttpOnly cookie. Use HTTPS (for example behind a reverse proxy) when exposing the app beyond
  your home network.

## Troubleshooting

| Symptom                                       | Fix                                                                                                         |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Banner "Garmin rejected the API key" (401/403) | The key expired or was revoked. Create a new one (see **What you need**), update `.env`, then restart.      |
| "Token request failed with 429"               | Garmin is rate-limiting token requests. The app waits and retries by itself; don't restart it in a loop.    |
| An activity shows "No detailed recording"     | It was imported without a FIT file (for example a GPX), or its file is still downloading.                   |
| Health "today" looks shifted by a day         | Set `TZ` to your time zone.                                                                                  |
| AI coach: "Ollama is not reachable"           | Start Ollama. In Docker, check that `OLLAMA_BASE_URL` is `http://host.docker.internal:11434`.               |
| AI coach: "Model … is not installed"          | `ollama pull <model>`, or pick an installed model in **Settings > AI coach**.                              |
| AI coach: "Not enough memory"                 | Pick a smaller model or lower `AI_NUM_CTX`, and close other memory-hungry apps.                             |
