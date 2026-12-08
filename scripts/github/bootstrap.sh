#!/usr/bin/env bash
# Set up the GitHub side of the beta roadmap: labels, milestones and the
# "RRC Beta" project. Idempotent: a second run changes nothing.
# Needs a gh token with the `project` scope (`gh auth refresh -s project`).
set -euo pipefail

REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
OWNER=${REPO%%/*}
PROJECT_TITLE="RRC Beta"

label() { # name color description
  gh label create "$1" --color "$2" --description "$3" --force --repo "$REPO" >/dev/null
}

echo "Labels"
label "type:feature" "a2eeef" "New behaviour for users"
label "type:bug" "d73a4a" "Something does not work as it should"
label "type:task" "c5def5" "Technical work: infra, refactor, docs"
label "type:spike" "fbca04" "Time-boxed research that ends in an ADR or a comment"
label "type:epic" "5319e7" "A milestone's parent issue"

for area in identity ingestion activities health training coach platform; do
  label "area:$area" "0e8a16" "Bounded context: $area (docs/adr/0000-context-map.md)"
done

label "status:needs-triage" "ededed" "New, not yet reviewed by triage"
label "status:ready" "0e8a16" "Meets the Definition of Ready; the owner set it"

label "priority:p0" "b60205" "Blocks use or loses data"
label "priority:p1" "d93f0b" "Asked for by several friends"
label "priority:p2" "fef2c0" "Everything else"

label "size:s" "bfdadc" "About 150 changed lines"
label "size:m" "7fc8c8" "About 400 changed lines"

label "source:beta" "1d76db" "Reported through the in-app Feedback button"
label "source:survey" "1d76db" "Comes from a friends survey"

echo "Milestones"
existing=$(gh api "repos/$REPO/milestones?state=all&per_page=100" --jq '.[].title')
while IFS= read -r title; do
  if grep -qxF "$title" <<<"$existing"; then
    echo "  exists: $title"
  else
    gh api -X POST "repos/$REPO/milestones" -f title="$title" >/dev/null
    echo "  created: $title"
  fi
done <<'EOF'
M0 Process
M1 Walking skeleton
M2 Identity & tenancy
M3 Ingestion
M4 Activities, load & health
M5 Beta wave 1
M6 COROS
M7 AI coach & wave 2
M8 Training & wave 3
Beta 1.x
Backlog
EOF

echo "Project"
number=$(gh project list --owner "$OWNER" --limit 100 --format json --jq ".projects[] | select(.title == \"$PROJECT_TITLE\") | .number")
if [[ -z "$number" ]]; then
  number=$(gh project create --owner "$OWNER" --title "$PROJECT_TITLE" --format json --jq .number)
  echo "  created: $PROJECT_TITLE (#$number)"
else
  echo "  exists: $PROJECT_TITLE (#$number)"
fi
# Linking an already linked repo is a no-op error; ignore it.
gh project link "$number" --owner "$OWNER" --repo "$REPO" >/dev/null 2>&1 || true

echo "Done. Views and built-in workflows are set up by hand in the project UI."
