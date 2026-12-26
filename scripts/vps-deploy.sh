#!/usr/bin/env bash
# Deploys a release to the VPS through the Coolify API. Driven by `make vps-deploy`.
#
#   vps-deploy.sh [VERSION]   set RRC_VERSION on the Coolify resource, then start its deploy
#
# VERSION defaults to the newest tag. The images for it must exist on ghcr.io (the release workflow pushes them).
# A rollback is the same command with the previous version: migrations only go forward, and the migrate service
# of an older image leaves a newer database alone.
# Needs COOLIFY_URL, COOLIFY_TOKEN (abilities write and deploy) and COOLIFY_RESOURCE_UUID (the uuid of the Coolify
# application that runs deploy/compose.vps.yaml from the repository) in the environment.
# DRY_RUN=1 prints both calls with the token masked and sends nothing.
set -euo pipefail
cd "$(dirname "$0")/.."

die() { echo "error: $*" >&2; exit 1; }

version_pattern='^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.]+)?$'
version="${1:-}"
version="${version#v}"
# Checked before anything else, so a typo never gets as far as the network.
if [ -n "$version" ]; then
  [[ "$version" =~ $version_pattern ]] || die "'$version' is not a version like 1.2.3"
fi

missing=0
for name in COOLIFY_URL COOLIFY_TOKEN COOLIFY_RESOURCE_UUID; do
  if [ -z "${!name:-}" ]; then
    echo "error: $name is not set" >&2
    missing=1
  fi
done
[ "$missing" -eq 0 ] || exit 1
[[ "$COOLIFY_RESOURCE_UUID" =~ ^[A-Za-z0-9_-]+$ ]] || die "COOLIFY_RESOURCE_UUID has characters a uuid does not have"

git fetch --tags --quiet 2>/dev/null || echo "warning: could not fetch tags, using the local ones" >&2
if [ -z "$version" ]; then
  version="$(git tag --list 'v*' --sort=-v:refname | head -1)"
  [ -n "$version" ] || die "there is no release tag yet: merge the release pull request first"
  version="${version#v}"
  [[ "$version" =~ $version_pattern ]] || die "'$version' is not a version like 1.2.3"
fi
git rev-parse -q --verify "refs/tags/v$version" >/dev/null || die "tag v$version does not exist"

api="${COOLIFY_URL%/}/api/v1"
envs_url="$api/applications/$COOLIFY_RESOURCE_UUID/envs"
deploy_url="$api/deploy?uuid=$COOLIFY_RESOURCE_UUID"
body="{\"key\":\"RRC_VERSION\",\"value\":\"$version\"}"

if [ -n "${DRY_RUN:-}" ]; then
  echo "[dry run] version $version, tag v$version exists. Nothing is sent. The calls would be:"
  printf 'PATCH %s\n  Authorization: Bearer ***\n  %s\n' "$envs_url" "$body"
  printf 'POST %s\n  Authorization: Bearer ***\n' "$deploy_url"
  exit 0
fi

response="$(mktemp)"
trap 'rm -f "$response"' EXIT

# call <method> <url> [json body]: prints the HTTP status and leaves the answer in $response. The token goes
# to curl through its config on stdin, so it never shows in the process list.
call() {
  local method="$1" url="$2" data="${3:-}" args=()
  [ -z "$data" ] || args=(--header 'Content-Type: application/json' --data "$data")
  curl --silent --show-error --output "$response" --write-out '%{http_code}' --request "$method" \
    --config - "${args[@]}" "$url" <<<"header = \"Authorization: Bearer $COOLIFY_TOKEN\""
}

fail() {
  echo "error: Coolify answered $1 to $2" >&2
  head -c 400 "$response" >&2
  echo >&2
  exit 1
}

echo "==> set RRC_VERSION=$version on the Coolify resource"
status="$(call PATCH "$envs_url" "$body")"
if [ "$status" = 404 ]; then
  echo "    RRC_VERSION does not exist yet, creating it"
  status="$(call POST "$envs_url" "$body")"
fi
case "$status" in 2??) ;; *) fail "$status" "setting RRC_VERSION" ;; esac

echo "==> start the deploy"
status="$(call POST "$deploy_url")"
case "$status" in 2??) ;; *) fail "$status" "the deploy request" ;; esac
cat "$response"
echo
echo "Deploy of $version started. Follow it in the Coolify dashboard."
