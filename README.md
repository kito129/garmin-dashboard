<p align="center"><img src="public/brand/rrc-logo.jpg" alt="Risotto Racing Club" width="360"></p>

# Risotto Racing Coach

## Start in 5 minutes (Docker)

```bash
cp .env.example .env          # set GARMIN_API_KEY and DASHBOARD_PASSWORD
docker compose -f compose.mac-prod.yml up -d --build  # then open http://<your-server>:3000
```

You need two things first:

1. A Garmin Connect Personal API key: Garmin Connect (web) → account settings → **Personal API Key**. Garmin shows it once. It expires after the period you pick (30 days to 1 year).
2. Docker, or Node.js 24+.

The first sync reads your whole history: about 2–5 minutes. After that it syncs every 30 minutes, and **Sync now** works any time.

## What you get

A self-hosted dashboard for your Garmin training and health data, read from a local SQLite copy.

```mermaid
flowchart LR
    W[Your watch] --> G[Garmin Connect] --> S[Sync] --> A[Activities and health]
    A --> T[Trends and analysis] --> P[Plans] --> C[AI coach]
```

### Training

- **Dashboard:** a widget grid you rearrange, resize and extend. The server saves the layout.
- **Activities:** a sortable, filterable table with totals and multi-select compare.
- **Activity detail:** route map, stacked charts, splits, laps, zones, running dynamics, best efforts.
- **Compare:** up to 3 activities side by side, or against earlier runs of the same route.
- **Trends:** volume by sport, fitness, fatigue and form (CTL, ATL, TSB), calendar, best-effort progression.

### Health and coaching

- **Health:** sleep, HRV, heart rate, stress, Body Battery, steps, respiration, SpO₂, weight.
- **Run analysis:** monthly volume, pace and heart rate, training standards, and a Progress tab on each plan.
- **Plans and AI coach** (optional): training plans and a chat, on a local model through [Ollama](https://ollama.com).

## Run locally (no Docker)

1. `npm install`
2. `cp .env.example .env` and set `GARMIN_API_KEY`
3. `npm run smoke`: optional, checks the key against the real API (about 30 seconds)
4. `npm run dev`: open `http://localhost:3000`

Everyday commands (`make` lists the rest):

| Command                  | What it does                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------- |
| `npm run check`          | Typecheck, lint, format check and tests. Run before committing.                    |
| `npm run sync -- --full` | Sync from the terminal. Also `--reparse`, `--fit-limit=N`.                         |
| `make compose-dev-up`    | Local dev stack in Docker: web on `:3001` (live reload, `./data`), api on `:8000`. |
| `make compose-backup`    | Copy the database to `./backups`.                                                  |
| `npm run format`         | Format everything. A Git hook formats the files you commit.                        |

## Update

```bash
git pull && docker compose -f compose.mac-prod.yml up -d --build   # migrations run on start
```

Data lives in the `rrc-data` volume. To use a folder instead, change the volume in `compose.mac-prod.yml` to `./data:/data` (writable by uid 1000).

## Releases and deploys

Production runs a release: a git tag built into a Docker image.

1. Open a pull request with a Conventional Commit title (`feat: …`, `fix: …`, `chore: …`). CI runs the checks, the build and the Playwright smoke on the compose stack. The repo squash-merges, so the title becomes the commit on `main`.
2. Merge the "chore(main): release x.y.z" pull request that release-please keeps open. It creates the tag `vx.y.z`.
3. Run `make deploy` (newest tag) or `make deploy VERSION=x.y.z`. It builds from the tag, snapshots the database, starts the container and waits until it is healthy: about 3–5 minutes.
4. Check the version in Settings or at the bottom of the sidebar.

If something breaks:

- `make deploy-status` shows the running version and the last deploys.
- `make rollback VERSION=x.y.z` starts an older release.
- Migrations only go forward. After a release that changed the schema, also run `make restore` with the snapshot saved before that deploy.

`make compose-up` builds your working tree for quick tries, and `make compose-restart` keeps the running release.

## Backups and environments

Production (`make deploy`, the `rrc-data` volume) and development (`npm run dev` or `make compose-dev-up`, `./data`) keep **separate databases**. Backups hold only the database; the app downloads FIT files from Garmin again when it needs them.

### Back up and restore

1. Back up: **Settings → Backup → Back up now**, or `make compose-backup`. Files go to `./backups` (`data/backups` in dev).
2. Restore: `make restore ENV=prod FILE=backups/garmin-….db`. Stop `npm run dev` or `make compose-dev-down` first when restoring dev.

### Copy data between environments

- `make copy FROM=dev TO=prod WHAT=plan,health` replaces those groups in `TO` with the ones in `FROM`.
- `WHAT` is `plan`, `activities` (with FIT files), `health`, `coach` (chats) or `all`.
- `copy` replaces, it does not merge. It first snapshots the target to `backups/auto` (the last 10 per environment are kept).
- A workout you linked by hand to an activity the target lacks gets unlinked; `copy` says how many.
- `copy` never touches the Garmin token, the sync state or Settings. Stop the dev container before copying into dev.

`make deploy`, `make compose-up` and `make compose-restart` also snapshot the running data.

## AI coach (optional)

Everything else works without it.

1. Install [Ollama](https://ollama.com) and keep it up to date.
2. `make ai-model`: pulls `gpt-oss:20b`, about 14 GB (10–30 minutes, depending on your connection).
3. Open **Settings → AI coach** to see installed models and run a test.

Good to know:

- Chat and plans need a model with tool calling (gpt-oss, qwen3.x). Others, such as `gemma3`, can still write activity feedback.
- Ollama Cloud models (`…:cloud`) are refused unless you allow them in Settings, because your training data then leaves this machine.
- In Docker the app reaches Ollama at `http://host.docker.internal:11434`. Avoid `OLLAMA_HOST=0.0.0.0`: it exposes Ollama, without authentication, to your whole network.

## Configuration

Environment variables, read from `.env`:

| Variable                | Purpose                                                              |
| ----------------------- | -------------------------------------------------------------------- |
| `GARMIN_API_KEY`        | **Required.** Garmin Connect Personal API key.                       |
| `DASHBOARD_PASSWORD`    | Password for the whole app. Set it whenever the app is on a network. |
| `AUTH_SECRET`           | Change it to sign every browser out without changing the password.   |
| `SYNC_INTERVAL_MINUTES` | Background sync interval, default `30`; `0` turns it off.            |
| `DATA_DIR`              | Database and FIT files, default `./data` (`/data` in Docker).        |
| `BACKUP_DIR`            | Backups folder, default `DATA_DIR/backups` (`/backups` in Docker).   |
| `TZ`                    | Time zone for "today" in health data (compose sets `Europe/Rome`).   |
| `OLLAMA_BASE_URL`       | Ollama server, default `http://localhost:11434`.                     |
| `AI_MODEL`              | Default model, `gpt-oss:20b`.                                        |
| `AI_NUM_CTX`            | Context window in tokens, default `16384`. Larger needs more memory. |

## How it works

```mermaid
flowchart LR
    G[Garmin Personal API] --> S[Sync] --> D[(SQLite + FIT files)] --> N[Next.js server] --> B[Browser]
```

### Sync

- The key is exchanged for a 24-hour token, cached in the database and renewed early, because Garmin rate-limits the token endpoint.
- The first sync reads all activities; later ones read the last 30 days. A lease in the database allows one sync at a time.
- Each activity's original FIT file is kept on disk. It is the only source of second-by-second data. Activities imported as GPX have no detailed data.
- Daily health data covers summaries, sleep, HRV and weight.

### Numbers

- Garmin does not provide training status, readiness or race predictions. The app computes fitness and fatigue from per-activity training load, and a VO₂ max estimate (VDOT) from runs.
- The Personal API now also has a daily VO₂ max endpoint, which the app does not read yet.

**Today vs next:** today this is one Next.js app with no separate backend, and the API key never reaches the browser. A multi-user beta for friends, with a FastAPI backend, is planned: see `docs/roadmap.md` and `docs/README.md`.

## Privacy

- Data stays on your server. The only outside requests go to Garmin, and to ollama.com if you allow Ollama Cloud models.
- Map tiles come from OpenFreeMap. The browser fetches tiles around your routes; the app does not send the routes.
- Git and the Docker image exclude `.env`, the database and FIT files.
- With `DASHBOARD_PASSWORD` set, every page and API route needs a sign-in (HttpOnly cookie). Use HTTPS when the app is reachable beyond your home network.
