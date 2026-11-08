<p align="center"><img src="public/brand/rrc-logo.jpg" alt="Risotto Racing Club" width="360"></p>

# Risotto Racing Coach

A self-hosted dashboard for your Garmin training and health data. It syncs from the Garmin Connect
Personal API into a local SQLite database. Pages read from that database, and each sync asks Garmin
only for what changed.

- **Dashboard.** A widget grid you can rearrange, resize and extend. The server saves the layout.
- **Activities.** A sortable, filterable table of every activity, with totals and multi-select compare.
- **Activity detail.** Route map, stacked charts, splits, laps, zones, running dynamics, best efforts.
- **Compare.** Up to 3 activities side by side, or against earlier runs of the same route.
- **Trends.** Volume by sport, fitness, fatigue and form (CTL, ATL, TSB), calendar, best-effort progression.
- **Health.** Sleep, HRV, heart rate, stress, Body Battery, steps, respiration, SpO₂, weight.
- **Plans and AI coach** (optional). Training plans and a chat, using a local model through
  [Ollama](https://ollama.com).

## Requirements

- A Garmin Connect Personal API key. Create it in Garmin Connect (web) under account settings,
  **Personal API Key**. Garmin shows it once, and it expires after the period you pick (30 days to 1 year).
- Docker, or Node.js 24+.

## Run with Docker

```bash
cp .env.example .env        # set GARMIN_API_KEY and DASHBOARD_PASSWORD
docker compose up -d --build
```

Open `http://<your-server>:3000`. The first sync starts shortly after boot and reads your whole
history, which takes a few minutes. After that it syncs every 30 minutes, and **Sync now** works any time.

Data lives in the `rrc-data` volume. To use a folder instead, change the volume in
`docker-compose.yml` to `./data:/data` (writable by uid 1000). To update, run
`git pull && docker compose up -d --build`. Migrations run on start.

## Run locally

```bash
npm install
cp .env.example .env        # set GARMIN_API_KEY
npm run smoke               # optional: check the key against the real API
npm run dev                 # http://localhost:3000
```

`make` lists the other commands. These are the common ones:

- `make compose-dev-up` starts live-reload development in Docker on `:3001`. It shares `./data` with
  `npm run dev`.
- `make compose-backup` copies the database to `./backups`.
- `npm run sync` syncs from the terminal. It accepts `--full`, `--reparse` and `--fit-limit=N`.
- `npm run check` runs typecheck, lint, the format check and tests.
- `npm run format` formats everything. `npm install` also installs a Git hook that runs ESLint and
  Prettier on the files you commit.

## Backups and environments

Production (`make deploy`, the `rrc-data` volume) and development (`npm run dev` or
`make compose-dev-up`, `./data`) keep **separate databases**. Backups hold only the database. The app
downloads FIT files from Garmin again when it needs them.

- **Settings > Backup > Back up now** saves a copy of the database to `./backups` (`BACKUP_DIR`; in dev
  `data/backups`). `make compose-backup` does the same from the terminal.
- `make copy FROM=dev TO=prod WHAT=plan,health` replaces those groups in `TO` with the ones in `FROM`.
  `WHAT` is `plan`, `activities` (with FIT files), `health`, `coach` (chats) or `all`.
- `make restore ENV=prod FILE=backups/garmin-….db` puts a backup back as that environment's database.
- `copy` replaces, it does not merge. It first saves a snapshot of the target to `backups/auto` (the
  last 10 per environment are kept). `make deploy`, `make compose-up` and `make compose-restart`
  also snapshot the running data.
- Plan texts travel with the plan and activity texts with the activities. If you linked a workout by
  hand to an activity the target does not have, `copy` unlinks the workout and says how many.
- Stop the dev container (`make compose-dev-down`) before copying into dev or restoring it, and stop
  `npm run dev` before a restore.
- `copy` never touches the Garmin token, the sync state or Settings.

## Releases and deploys

Production runs a release, which is a git tag built into a Docker image.

1. Work on a branch and open a pull request. Its title must be a Conventional Commit (`feat: …`,
   `fix: …`, `chore: …`). CI runs the checks, the build and the image build. The repository
   squash-merges, so the title becomes the commit on `main`.
2. After each merge, release-please opens or updates a pull request called "chore(main): release
   x.y.z" with the new version and the changelog. Merge it when you want to release. It creates the
   tag `vx.y.z` and a GitHub Release.
3. Run `make deploy` for the newest tag or `make deploy VERSION=x.y.z`. It builds the image from the
   tag, saves a snapshot of the database, starts the container and waits until it is healthy. The
   version shows in Settings and at the bottom of the sidebar.

`make deploy-status` shows the running version and the last deploys. `make rollback VERSION=x.y.z`
starts an older release. Migrations only go forward, so after a release that changed the schema, also
restore the snapshot saved before that deploy with `make restore`. `make compose-up` builds whatever
is in your working tree, for quick tries, and `make compose-restart` keeps the release that is
running.

## AI coach

Optional. Without Ollama everything else works.

1. Install [Ollama](https://ollama.com) and keep it up to date.
2. `make ai-model` pulls the default `gpt-oss:20b` (about 14 GB).
3. Open **Settings > AI coach** to see installed models and run a test.

- Chat and plans need a model with tool calling (gpt-oss, qwen3.x). Others, such as `gemma3`, can
  still write activity feedback.
- Ollama Cloud models (`…:cloud`) are refused unless you allow them in Settings, because your
  training data then leaves this machine.
- In Docker the app reaches Ollama at `http://host.docker.internal:11434` (set in the compose files).
  Avoid `OLLAMA_HOST=0.0.0.0`, because it exposes Ollama, unauthenticated, to your whole network.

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

```text
Garmin Personal API ──► sync (src/lib/sync) ──► SQLite + FIT files (DATA_DIR)
                                                     │
                       Next.js server components & route handlers ──► browser
```

- One Next.js app, no separate backend. The API key never reaches the browser.
- The app exchanges the key for a 24-hour token, caches it in the database and renews it early,
  because Garmin rate-limits the token endpoint.
- The first sync reads all activities, and later ones read the last 30 days. The sync keeps the
  original FIT file of each activity on disk. It is the only source of second-by-second data.
- Daily health data covers summaries, sleep, HRV and weight.
- A lease in the database allows only one sync at a time.
- Garmin's API does not provide VO₂ max, training status, readiness or race predictions. The app
  computes fitness and fatigue from per-activity training load.
- Activities imported with a GPX instead of a FIT file have no detailed data.

## Privacy

- Data stays on your server. The only outside requests go to Garmin, and to ollama.com if you allow
  Ollama Cloud models.
- Map tiles come from OpenFreeMap. The browser fetches tiles around your routes, but the app does
  not send the routes themselves.
- Git and the Docker image exclude `.env`, the database and FIT files.
- With `DASHBOARD_PASSWORD` set, every page and API route needs a sign-in (HttpOnly cookie). Use HTTPS
  when exposing the app beyond your home network.
