<p align="center"><img src="public/brand/rrc-logo.jpg" alt="Risotto Racing Club" width="360"></p>

# Risotto Racing Coach

A self-hosted dashboard for your Garmin training and health data. Start it in about 5 minutes:

1. `cp .env.example .env`
2. In `.env`, set `GARMIN_API_KEY` and `DASHBOARD_PASSWORD`.
3. `docker compose -f compose.mac-prod.yml up -d --build`
4. Open `http://localhost:3000`, or `http://<your-server>:3000`.

The first sync reads your whole history in 2 to 5 minutes. After that the app syncs every 30 minutes, and **Sync now** works any time.

## Before you start

You need two things:

1. A Garmin Connect Personal API key. In Garmin Connect on the web, open account settings, then **Personal API Key**. Garmin shows the key once, and it expires after the period you pick (30 days to 1 year).
2. Docker, or Node.js 24 or later.

## What you get

The app copies your Garmin data into a SQLite database on your machine and reads everything from there.

```mermaid
flowchart LR
    W[Your watch] --> G[Garmin Connect] --> S[Sync] --> A[Activities and health]
    A --> T[Trends and analysis] --> P[Plans] --> C[AI coach]
```

### Training

- **Dashboard.** A grid of widgets you can move, resize and add. The server saves the layout.
- **Activities.** A table you can sort and filter, with totals. Select up to 3 rows to compare them.
- **Activity detail.** Route map with 3D terrain, charts, splits, laps, zones, running dynamics and best efforts.
- **Compare.** Up to 3 activities side by side, or one run against earlier runs of the same route.
- **Trends.** Volume by sport, fitness, fatigue and form (CTL, ATL, TSB), a calendar and best-effort progression.

### Activity charts

- Overlay up to 3 metrics on one plot, each with its own colored axis.
- Zoom into part of an activity to see the stats of that range.
- Pick a lap to zoom to it.
- The heart rate line takes the color of your heart rate zones.
- On a phone, scrub, pinch to zoom and open the chart full screen.

### Health and coaching

- **Health.** Sleep, HRV, heart rate, stress, Body Battery, steps, respiration, SpO₂ and weight.
- **Run analysis.** Monthly volume, pace and heart rate, training standards, and a Progress tab on each plan.
- **Plans and AI coach** (optional). Training plans and a chat, on a local model through [Ollama](https://ollama.com). Workouts export as FIT files for the watch, and a plan exports as an `.ics` calendar.

## Run without Docker

1. `npm install` (1 to 2 minutes).
2. `cp .env.example .env` and set `GARMIN_API_KEY`.
3. Optional: `npm run smoke` checks the key against the real API in about 30 seconds.
4. `npm run dev`, then open `http://localhost:3000`.

Everyday commands (`make` lists the rest):

| Command                  | What it does                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------- |
| `npm run check`          | Typecheck, lint, format check and tests. Run it before every commit.               |
| `npm run sync -- --full` | Sync from the terminal. Also takes `--reparse` and `--fit-limit=N`.                |
| `make compose-dev-up`    | Local dev stack in Docker: web on `:3001` (live reload, `./data`), api on `:8000`. |
| `make compose-backup`    | Copy the database to `./backups`.                                                  |
| `npm run format`         | Format everything. A Git hook formats the files you commit.                        |

## Update

```bash
git pull && docker compose -f compose.mac-prod.yml up -d --build   # migrations run on start
```

Your data lives in the `rrc-data` volume. To keep it in a folder instead, change the volume in `compose.mac-prod.yml` to `./data:/data`. The folder must be writable by uid 1000.

## Configuration

The app reads these variables from `.env`. Only the first one is required.

Start with these:

| Variable                | Purpose                                                                        |
| ----------------------- | ------------------------------------------------------------------------------ |
| `GARMIN_API_KEY`        | **Required.** Your Garmin Connect Personal API key.                            |
| `DASHBOARD_PASSWORD`    | Password for the whole app. Set it whenever the app is reachable on a network. |
| `AUTH_SECRET`           | Change it to sign out every browser without changing the password.             |
| `SYNC_INTERVAL_MINUTES` | Background sync interval, default `30`. `0` turns it off.                      |
| `TZ`                    | Time zone for "today" in health data. The compose files set `Europe/Rome`.     |

Storage:

| Variable     | Purpose                                                              |
| ------------ | -------------------------------------------------------------------- |
| `DATA_DIR`   | Database and FIT files. Default `./data`, or `/data` in Docker.      |
| `BACKUP_DIR` | Backups folder. Default `DATA_DIR/backups`, or `/backups` in Docker. |

AI coach:

| Variable          | Purpose                                                              |
| ----------------- | -------------------------------------------------------------------- |
| `OLLAMA_BASE_URL` | Ollama server, default `http://localhost:11434`.                     |
| `AI_MODEL`        | Default model, `gpt-oss:20b`.                                        |
| `AI_NUM_CTX`      | Context window in tokens, default `16384`. Larger needs more memory. |

Development and servers (leave them empty on a home install):

| Variable                      | Purpose                                                              |
| ----------------------------- | -------------------------------------------------------------------- |
| `API_ORIGIN`                  | The FastAPI backend. A value turns on user accounts (see below).     |
| `COMPOSE_PROFILES`            | `observability` adds Grafana on `:3002` to the local Docker stack.   |
| `SENTRY_DSN`                  | GlitchTip address for error reports. Empty means no error reporting. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Where traces and logs go. Empty means none are sent.                 |

With `API_ORIGIN` set, everyone signs in with an email and a password of their own, and `DASHBOARD_PASSWORD` is ignored. The value is built into the app, so set it before `npm run build`. The local Docker stack runs this way and creates only a tester, who is a member. Make your own owner once:

```bash
docker compose exec api python -m app.identity.cli create-user --email <email> --role owner
```

## Backups

Your installation (`docker compose -f compose.mac-prod.yml`, the `rrc-data` volume) and development (`npm run dev` or `make compose-dev-up`, `./data`) keep **separate databases**. Backups hold only the database. The app downloads FIT files from Garmin again when it needs them.

1. Back up: **Settings → Backup → Back up now**, or `make compose-backup`. Files go to `./backups`, or `data/backups` in development.
2. Restore: `make restore ENV=prod FILE=backups/garmin-….db`. To restore development, first stop `npm run dev` or run `make compose-dev-down`.

To copy data between the two, run `make copy FROM=dev TO=prod WHAT=plan,health`:

- `WHAT` is `plan`, `activities` (with FIT files), `health`, `coach` (chats) or `all`.
- `copy` replaces those groups in `TO`. It does not merge.
- Before it writes, `copy` saves a snapshot of the target to `backups/auto` and keeps the last 10.
- It never touches the Garmin token, the sync state or Settings.
- A workout you linked by hand to an activity the target lacks gets unlinked, and `copy` says how many.

## AI coach (optional)

Everything else works without it.

1. Install [Ollama](https://ollama.com) and keep it up to date.
2. `make ai-model` pulls `gpt-oss:20b`, about 14 GB (10 to 30 minutes, depending on your connection).
3. Open **Settings → AI coach** to see the installed models and run a test.

Good to know:

- Chat and plans need a model with tool calling, such as gpt-oss or qwen3. Other models, such as `gemma3`, can still write activity feedback.
- The app refuses Ollama Cloud models (`…:cloud`) unless you allow them in Settings, because your training data would then leave your machine.
- In Docker the app reaches Ollama at `http://host.docker.internal:11434`. Avoid `OLLAMA_HOST=0.0.0.0`: it opens Ollama, without a password, to your whole network.

## Privacy

- Your data stays on your server. The server calls only Garmin, and ollama.com if you allow cloud models.
- The browser loads map tiles from OpenFreeMap and 3D terrain tiles from Mapterhorn for the area around a route. The app never sends the route itself.
- Error reports and traces leave the server only when you set `SENTRY_DSN` or `OTEL_EXPORTER_OTLP_ENDPOINT`. They never carry health values, keys or request bodies.
- Git and the Docker image exclude `.env`, the database and FIT files.
- With `DASHBOARD_PASSWORD` set, every page and API route needs a sign-in (HttpOnly cookie). Use HTTPS when the app is reachable beyond your home network.

## How it works

```mermaid
flowchart LR
    G[Garmin Personal API] --> S[Sync] --> D[(SQLite + FIT files)] --> N[Next.js server] --> B[Browser]
```

- The app exchanges your key for a 24-hour token, caches it in the database and renews it early, because Garmin rate-limits the token endpoint.
- The first sync reads every activity. Later syncs read the last 30 days. A lease in the database allows one sync at a time.
- Each activity's original FIT file stays on disk. It is the only source of second-by-second data, so activities imported as GPX have no detailed charts.
- Daily health data covers summaries, sleep, HRV and weight.
- Garmin does not provide training status, readiness or race predictions. The app computes fitness and fatigue from the training load of each activity, and a VO₂ max estimate (VDOT) from runs.

The Next.js server does almost everything, and the API key never reaches the browser. A FastAPI backend in `backend/` already serves `/api/version` and will take over the rest for a multi-user version. `docs/roadmap.md` has the milestones and `docs/README.md` maps the other docs.

## Releases (maintainer)

Each release is a git tag built into a Docker image.

1. Open a pull request with a Conventional Commit title (`feat: …`, `fix: …`, `chore: …`). CI runs the checks, the build and a Playwright smoke test. The repo squash-merges, so the title becomes the commit on `main`.
2. Merge the "chore(main): release x.y.z" pull request that release-please keeps open. It creates the tag `vx.y.z`.
3. Deploy with `make deploy VERSION=x.y.z` on the Mac (3 to 5 minutes, with a database snapshot first), or `make vps-deploy VERSION=x.y.z` on the server described in `deploy/README.md`.
4. Check the version in Settings or at the bottom of the sidebar.

If something breaks:

- `make deploy-status` shows the running version and the last deploys.
- `make rollback VERSION=x.y.z` starts an older release.
- Migrations only go forward. After a release that changed the schema, also run `make restore` with the snapshot saved before that deploy.

## License

MIT. See [LICENSE](LICENSE).
