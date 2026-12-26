# Risotto Racing Coach: common commands. Run `make` to list them.

# Bare `docker compose` now reads compose.yaml, the local dev stack. These targets act on the Mac prod file.
export COMPOSE_FILE ?= compose.mac-prod.yml
COMPOSE     := docker compose
DEV_COMPOSE := docker compose -f compose.yaml
IMAGE       := risotto-racing-coach
SERVICE     := rrc
STAMP       := $(shell date +%Y%m%d-%H%M%S)
AI_MODEL    ?= gpt-oss:20b

.DEFAULT_GOAL := help
.PHONY: help install dev check test lint typecheck build start sync sync-full smoke gen-api db-generate \
        image deploy deploy-status rollback vps-deploy compose-up compose-down compose-restart compose-logs compose-ps compose-shell compose-backup \
        copy restore snapshot-prod compose-dev-up compose-dev-down compose-dev-logs compose-dev-shell \
        ai-model ai-smoke clean

help: ## Show this list
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z_-]+:.*## / {printf "  \033[1m%-12s\033[0m %s\n", $$1, $$2} /^## / {printf "\n%s\n", substr($$0, 4)}' $(MAKEFILE_LIST)

## Local development (Node on this machine)
install: ## Install dependencies
	npm install
dev: ## Dev server with live reload on http://localhost:3000
	npm run dev
check: ## Typecheck, lint, format check and tests (run before committing)
	npm run check
test: ## Unit tests
	npm test
lint: ## ESLint
	npm run lint
typecheck: ## TypeScript
	npm run typecheck
build: ## Production build
	npm run build
start: build ## Production server from the local build
	npm start
sync: ## Sync new data from Garmin into ./data
	npm run sync
sync-full: ## Re-read the whole history from Garmin
	npm run sync -- --full
smoke: ## Check the Garmin API key end to end
	npm run smoke
gen-api: ## Regenerate API types from openapi/garmin-personal.json
	npm run gen:api
db-generate: ## Create a migration after changing src/lib/db/schema.ts
	npm run db:generate

## Docker: production stack (http://localhost:3000)
image: ## Build the production image
	docker build -t $(IMAGE) .
deploy: ## Release to prod from a git tag: make deploy VERSION=0.2.0 (default: the newest tag)
	@scripts/deploy.sh deploy "$(VERSION)"
deploy-status: ## Which release runs in prod, its health and the last deploys
	@scripts/deploy.sh status
rollback: ## Run an older release again: make rollback VERSION=0.1.0 (mind the migrations)
	@scripts/deploy.sh rollback "$(VERSION)"
vps-deploy: ## Release to the VPS through Coolify: make vps-deploy VERSION=0.6.0 (default: the newest tag; DRY_RUN=1 prints the calls)
	@DRY_RUN="$(DRY_RUN)" scripts/vps-deploy.sh "$(VERSION)"
compose-up: snapshot-prod ## Build the working tree (not a release) and start it; snapshots the data first
	$(COMPOSE) up -d --build
compose-down: ## Stop and remove the container (data volume is kept)
	$(COMPOSE) down
compose-restart: snapshot-prod ## Recreate the container, e.g. after editing .env (keeps the running release)
	APP_VERSION=$$(scripts/deploy.sh current) $(COMPOSE) up -d --force-recreate
compose-logs: ## Follow the logs
	$(COMPOSE) logs -f --tail=100
compose-ps: ## Container status and health
	$(COMPOSE) ps
compose-shell: ## Shell inside the running container
	$(COMPOSE) exec $(SERVICE) sh
compose-backup: ## Copy the database (activities, notes, scores, layout) to ./backups
	@mkdir -p backups
	$(COMPOSE) exec -T $(SERVICE) node -e "require('better-sqlite3')('/data/garmin.db').backup('/tmp/garmin-backup.db').then(() => console.log('snapshot taken'))"
	$(COMPOSE) cp $(SERVICE):/tmp/garmin-backup.db backups/garmin-$(STAMP).db
	$(COMPOSE) exec -T $(SERVICE) rm -f /tmp/garmin-backup.db
	@echo "Saved backups/garmin-$(STAMP).db (FIT files are re-downloaded from Garmin when needed)"
snapshot-prod:
	@scripts/env-data.sh snapshot-prod before-deploy

## Data between environments (dev = ./data on this machine, prod = the Docker volume)
copy: ## Replace data in TO with FROM's: make copy FROM=dev TO=prod WHAT=plan,health (or activities, coach, all)
	@scripts/env-data.sh copy "$(FROM)" "$(TO)" "$(WHAT)"
restore: ## Put a backup back as one database: make restore ENV=prod FILE=backups/garmin-<date>.db
	@scripts/env-data.sh restore "$(ENV)" "$(FILE)"

## Docker: local dev stack, compose.yaml (web on http://localhost:3001, api on :8000)
compose-dev-up: ## Start web (live reload, ./data), api, db and migrate; observability with COMPOSE_PROFILES
	$(DEV_COMPOSE) up -d --build
compose-dev-down: ## Stop the dev stack
	$(DEV_COMPOSE) down
compose-dev-logs: ## Follow the dev stack logs
	$(DEV_COMPOSE) logs -f --tail=100
compose-dev-shell: ## Shell inside the dev web container
	$(DEV_COMPOSE) exec web sh

## AI coach (Ollama runs on the host, not in Docker)
ai-model: ## Download the AI model into Ollama (AI_MODEL=..., default gpt-oss:20b)
	ollama pull $(AI_MODEL)
ai-smoke: ## Write AI feedback for the latest activity with the configured model (prints only)
	npm run ai:smoke

## Housekeeping
clean: ## Remove local build output (.next); data is untouched
	rm -rf .next
