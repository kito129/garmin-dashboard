#!/usr/bin/env bash
# Moves data between the two environments: dev is ./data on this machine, prod is the Docker volume
# behind the production container. Driven by `make copy` and `make restore`.
#
#   env-data.sh copy FROM TO WHAT      replace WHAT (plan,activities,health,coach|all) in TO with FROM's
#   env-data.sh restore ENV FILE       put a backup file back as ENV's database
#   env-data.sh snapshot-prod LABEL    snapshot prod before a deploy; quiet when nothing is running
#
# The prod side always runs inside the container, so SQLite locks are shared with the app. Every
# change to a target is preceded by a snapshot in $BACKUP_ROOT/auto (the last $KEEP_SNAPSHOTS per
# environment are kept). Overridable for tests: PROD_CONTAINER, DEV_DATA, BACKUP_ROOT.
set -euo pipefail
cd "$(dirname "$0")/.."

# Bare `docker compose` reads compose.yaml, the local dev stack: production is always the Mac file.
export COMPOSE_FILE="${COMPOSE_FILE:-compose.mac-prod.yml}"

DEV_DATA="${DEV_DATA:-data}"
BACKUP_ROOT="${BACKUP_ROOT:-backups}"
AUTO_DIR="$BACKUP_ROOT/auto"
KEEP="${KEEP_SNAPSHOTS:-10}"
KNOWN_GROUPS=" plan activities health coach all "
PROD=""
TMP=""

die() { echo "error: $*" >&2; exit 1; }

prod_container() {
  if [ -n "${PROD_CONTAINER:-}" ]; then echo "$PROD_CONTAINER"; return; fi
  docker compose ps -q --status running rrc 2>/dev/null | head -1 || true
}

need_prod() {
  PROD="$(prod_container)"
  [ -n "$PROD" ] || die "the production container is not running (start it with: make compose-up)"
}

# A dev container reads ./data through Docker's shared filesystem, which does not share SQLite's
# locks with a process on this machine: never write to the file while it is up.
guard_dev_idle() {
  local running
  running="$(docker compose -f compose.yaml ps -q --status running web 2>/dev/null | head -1 || true)"
  [ -z "$running" ] || die "the dev web container is running and has $DEV_DATA/garmin.db open; stop it first (make compose-dev-down)"
}

need_dev_db() { [ -f "$DEV_DATA/garmin.db" ] || die "no dev database in $DEV_DATA (start the dev app once: npm run dev)"; }

confirm() {
  [ "${YES:-}" = 1 ] && return 0
  printf '%s\n' "$@"
  local answer=""
  read -r -p "Continue? [y/N] " answer || true
  [[ "$answer" =~ ^[Yy]$ ]] || die "cancelled, nothing was changed"
}

# SQLite's online backup, consistent even while the app writes.
BACKUP_JS="require('better-sqlite3')(process.argv[1]).backup(process.argv[2]).then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); })"

host_snapshot() { node -e "$BACKUP_JS" "$1" "$2"; }

prod_snapshot() {
  docker exec "$PROD" node -e "$BACKUP_JS" /data/garmin.db /tmp/rrc-snapshot.db
  docker cp "$PROD:/tmp/rrc-snapshot.db" "$1"
  docker exec "$PROD" rm -f /tmp/rrc-snapshot.db
}

snapshot() {
  local env="$1" label="$2" dest
  mkdir -p "$AUTO_DIR"
  dest="$AUTO_DIR/garmin-$(date +%Y%m%d-%H%M%S)-$env-$label.db"
  case "$env" in
    dev) [ -f "$DEV_DATA/garmin.db" ] || return 0; host_snapshot "$DEV_DATA/garmin.db" "$dest" ;;
    prod) prod_snapshot "$dest" ;;
  esac
  echo "snapshot of $env saved: $dest"
  { ls -1t "$AUTO_DIR"/garmin-*-"$env"-*.db 2>/dev/null || true; } | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "$old"; done
}

cleanup() {
  [ -z "$TMP" ] || rm -rf "$TMP"
  # Files docker cp creates in the container belong to root.
  [ -z "$PROD" ] || docker exec -u root "$PROD" rm -rf /tmp/rrc-copy >/dev/null 2>&1 || true
}

cmd_copy() {
  local from="$1" to="$2" what="$3" group has_activities=0
  [[ "$from" =~ ^(dev|prod)$ && "$to" =~ ^(dev|prod)$ ]] || die "FROM and TO must each be dev or prod (make copy FROM=dev TO=prod WHAT=plan,health)"
  [ "$from" != "$to" ] || die "FROM and TO are the same environment"
  [ -n "$what" ] || die "WHAT is required: plan, activities, health, coach (comma separated) or all"
  local IFS=','
  for group in $what; do
    [[ "$KNOWN_GROUPS" == *" $group "* ]] || die "unknown group '$group' (use plan, activities, health, coach or all)"
    case "$group" in activities | all) has_activities=1 ;; esac
  done
  IFS=$' \t\n'

  if [ "$from" = prod ] || [ "$to" = prod ]; then need_prod; fi
  if [ "$from" = dev ] || [ "$to" = dev ]; then need_dev_db; fi
  if [ "$to" = dev ]; then guard_dev_idle; fi

  confirm "This replaces '$what' in $to with the same data from $from." \
    "A snapshot of $to is saved in $AUTO_DIR first (the last $KEEP are kept)."

  TMP="$(mktemp -d)"
  trap cleanup EXIT
  local work="$TMP/work" src_fit=""
  mkdir -p "$work"

  snapshot "$to" before-copy

  # The source is read from a snapshot, never from the live file.
  if [ "$from" = dev ]; then
    host_snapshot "$DEV_DATA/garmin.db" "$work/src.db"
    if [ "$has_activities" = 1 ] && [ -d "$DEV_DATA/fit" ]; then src_fit="$DEV_DATA/fit"; fi
  else
    prod_snapshot "$work/src.db"
    if [ "$has_activities" = 1 ]; then docker cp "$PROD:/data/fit" "$work/src-fit" && src_fit="$work/src-fit"; fi
  fi

  if [ "$to" = prod ]; then
    docker exec "$PROD" mkdir -p /tmp/rrc-copy
    cp scripts/copy-data.mjs "$work/copy-data.mjs"
    docker cp "$work/." "$PROD:/tmp/rrc-copy/"
    local fit_args=()
    if [ -n "$src_fit" ]; then
      [ "$from" = dev ] && docker cp "$src_fit" "$PROD:/tmp/rrc-copy/src-fit"
      fit_args=(--src-fit=/tmp/rrc-copy/src-fit --dst-fit=/data/fit)
    fi
    docker exec "$PROD" node /tmp/rrc-copy/copy-data.mjs --src=/tmp/rrc-copy/src.db --dst=/data/garmin.db --what="$what" "${fit_args[@]}"
  else
    local fit_args=()
    [ -z "$src_fit" ] || fit_args=(--src-fit="$src_fit" --dst-fit="$DEV_DATA/fit")
    node scripts/copy-data.mjs --src="$work/src.db" --dst="$DEV_DATA/garmin.db" --what="$what" "${fit_args[@]}"
  fi
  echo "done: '$what' in $to now matches $from"
}

cmd_restore() {
  local env="$1" file="$2"
  [[ "$env" =~ ^(dev|prod)$ ]] || die "ENV must be dev or prod (make restore ENV=prod FILE=backups/garmin-....db)"
  [ -f "$file" ] || die "FILE not found: '$file' (look in $BACKUP_ROOT and $AUTO_DIR)"
  [ "$(head -c 15 "$file")" = "SQLite format 3" ] || die "'$file' is not a SQLite database"

  confirm "This replaces the whole $env database (activities, plans, notes, health, chats, layout) with $file." \
    "A snapshot of $env is saved in $AUTO_DIR first."

  if [ "$env" = dev ]; then
    guard_dev_idle
    echo "Make sure 'npm run dev' is stopped: a file swapped under a running server is not safe."
    snapshot dev before-restore
    mkdir -p "$DEV_DATA"
    cp "$file" "$DEV_DATA/garmin.db"
    rm -f "$DEV_DATA/garmin.db-wal" "$DEV_DATA/garmin.db-shm"
  else
    need_prod
    snapshot prod before-restore
    local volume image dir
    volume="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' "$PROD")"
    image="$(docker inspect -f '{{.Config.Image}}' "$PROD")"
    [ -n "$volume" ] || die "the production container has no volume at /data"
    dir="$(cd "$(dirname "$file")" && pwd)"
    # The app is stopped while the file is swapped, and its -wal/-shm files are removed with it.
    docker stop "$PROD" >/dev/null
    if ! docker run --rm --entrypoint sh -v "$volume:/data" -v "$dir:/restore:ro" "$image" \
      -c "cp '/restore/$(basename "$file")' /data/garmin.db && rm -f /data/garmin.db-wal /data/garmin.db-shm"; then
      docker start "$PROD" >/dev/null
      die "the restore failed; the app was started again with its previous data"
    fi
    docker start "$PROD" >/dev/null
  fi
  echo "done: $env now uses $file (the previous state is in $AUTO_DIR)"
}

case "${1:-}" in
  copy) cmd_copy "${2:-}" "${3:-}" "${4:-}" ;;
  restore) cmd_restore "${2:-}" "${3:-}" ;;
  snapshot-prod)
    # Before make up / make restart. Nothing to protect when no container is running yet.
    [ "${SKIP_SNAPSHOT:-}" != 1 ] || exit 0
    PROD="$(prod_container)"
    if [ -z "$PROD" ]; then echo "no production container running, no snapshot needed"; exit 0; fi
    snapshot prod "${2:-before-deploy}"
    ;;
  *) die "usage: env-data.sh copy FROM TO WHAT | restore ENV FILE | snapshot-prod [LABEL]" ;;
esac
