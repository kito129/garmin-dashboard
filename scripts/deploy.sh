#!/usr/bin/env bash
# Deploys a tagged release to the production container. Driven by `make deploy`, `make rollback`
# and `make deploy-status`.
#
#   deploy.sh deploy [VERSION]    build vVERSION (default: the newest tag) and run it
#   deploy.sh rollback VERSION    run an older release again (asks first: migrations only go forward)
#   deploy.sh status              the version and health of the running container
#   deploy.sh current             the image tag of the running container, "latest" when none
#
# The image is built from `git archive` of the tag, so it never contains uncommitted work or .env,
# and the working tree is left alone. A snapshot of the production database is taken first.
# Overridable for tests: COMPOSE_FILE (docker compose reads it), DEPLOY_HISTORY, YES=1 to skip the question.
set -euo pipefail
cd "$(dirname "$0")/.."

# Bare `docker compose` reads compose.yaml, the local dev stack: production is always the Mac file.
export COMPOSE_FILE="${COMPOSE_FILE:-compose.mac-prod.yml}"

IMAGE="risotto-racing-coach"
SERVICE="rrc"
HISTORY="${DEPLOY_HISTORY:-backups/deploy-history.log}"

die() { echo "error: $*" >&2; exit 1; }

container() { docker compose ps -q --status running "$SERVICE" 2>/dev/null | head -1 || true; }

# "0.2.0" from the running container's image, "latest" when it is a local build or nothing runs.
current_tag() {
  local id image
  id="$(container)"
  [ -n "$id" ] || { echo latest; return; }
  image="$(docker inspect -f '{{.Config.Image}}' "$id")"
  case "$image" in *:*) echo "${image##*:}" ;; *) echo latest ;; esac
}

confirm() {
  [ "${YES:-}" = 1 ] && return 0
  printf '%s\n' "$@"
  local answer=""
  read -r -p "Continue? [y/N] " answer || true
  [[ "$answer" =~ ^[Yy]$ ]] || die "cancelled, nothing was changed"
}

resolve_version() {
  local version="${1:-}"
  git fetch --tags --quiet 2>/dev/null || echo "warning: could not fetch tags, using the local ones" >&2
  if [ -z "$version" ]; then
    version="$(git tag --list 'v*' --sort=-v:refname | head -1)"
    [ -n "$version" ] || die "there is no release tag yet: merge the release pull request first"
  fi
  version="${version#v}"
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.]+)?$ ]] || die "'$version' is not a version like 1.2.3"
  git rev-parse -q --verify "refs/tags/v$version" >/dev/null || die "tag v$version does not exist"
  echo "$version"
}

build_image() {
  local version="$1"
  if docker image inspect "$IMAGE:$version" >/dev/null 2>&1; then
    echo "image $IMAGE:$version already exists, reusing it"
    return
  fi
  echo "building $IMAGE:$version from tag v$version"
  git archive --format=tar "v$version" |
    docker build --build-arg "VERSION=$version" --build-arg "GIT_SHA=$(git rev-parse "v$version^{commit}")" \
      --build-arg API_ORIGIN= -t "$IMAGE:$version" -
}

wait_healthy() {
  local id status="starting" i
  id="$(container)"
  [ -n "$id" ] || return 1
  for i in $(seq 1 60); do
    status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$id")"
    case "$status" in healthy) return 0 ;; unhealthy) return 1 ;; esac
    sleep 3
  done
  return 1
}

run_release() {
  local mode="$1" version="$2" previous
  previous="$(current_tag)"
  build_image "$version"
  SKIP_SNAPSHOT="${SKIP_SNAPSHOT:-}" scripts/env-data.sh snapshot-prod "before-deploy-v$version"
  echo "starting $version (was: $previous)"
  APP_VERSION="$version" docker compose up -d --no-build
  mkdir -p "$(dirname "$HISTORY")"
  printf '%s %s %s (was %s)\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$mode" "$version" "$previous" >>"$HISTORY"
  if wait_healthy; then
    echo "done: $version is running and healthy"
  else
    echo "error: $version did not become healthy. Logs: make compose-logs" >&2
    [ "$previous" = latest ] || echo "Back to the previous release: make rollback VERSION=$previous" >&2
    exit 1
  fi
}

cmd_deploy() {
  local version
  version="$(resolve_version "${1:-}")"
  confirm "Deploy v$version to production (running now: $(current_tag))." \
    "A snapshot of the production database is saved first."
  run_release deploy "$version"
}

cmd_rollback() {
  local version
  [ -n "${1:-}" ] || die "usage: rollback VERSION (see $HISTORY for what ran before)"
  version="$(resolve_version "$1")"
  confirm "Roll production back to v$version (running now: $(current_tag))." \
    "Database migrations only go forward: if a newer release changed the schema, restore the snapshot taken" \
    "before that deploy too (make restore ENV=prod FILE=backups/auto/<snapshot>.db)."
  run_release rollback "$version"
}

cmd_status() {
  local id version health
  id="$(container)"
  [ -n "$id" ] || { echo "the production container is not running"; return 0; }
  version="$(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "$id")"
  health="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}no healthcheck{{end}}' "$id")"
  echo "running: ${version:-unknown} (image $(docker inspect -f '{{.Config.Image}}' "$id")), $health"
  [ ! -f "$HISTORY" ] || { echo "last deploys:"; tail -n 5 "$HISTORY"; }
}

case "${1:-}" in
  deploy) cmd_deploy "${2:-}" ;;
  rollback) cmd_rollback "${2:-}" ;;
  status) cmd_status ;;
  current) current_tag ;;
  *) die "usage: deploy.sh deploy [VERSION] | rollback VERSION | status | current" ;;
esac
