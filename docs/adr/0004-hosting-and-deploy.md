---
status: accepted (the Mac prod paragraph is superseded by 0010, the server choice by 0013)
date: 2026-12-07
decision-makers: owner
---

# 0004: Hosting and deploy

## Context and Problem

The owner chose one Hetzner Cloud VPS with 8 GB of RAM, managed with Coolify (2026-12-02). It runs the Next.js web, the FastAPI api, the worker (its queue is decided in M3) and Postgres, plus Grafana, Loki, Tempo, Prometheus and GlitchTip, which are reachable only over Tailscale (ADR-0007). Releases come from release-please tags. The Mac prod (Next + SQLite, `make deploy`) keeps running until M8. This ADR fixes the server type, the RAM budget, how a tag reaches the VPS, staging, the domain, rollback with forward-only Alembic migrations, and where the data lives.

## Considered Options

**Server type.** Hetzner list prices excl. VAT on 2026-12-07, to check at order:

- CX33: 4 shared x86 vCPU, 8 GB, 80 GB NVMe, €8.99.
- CPX32: 4 shared AMD vCPU, 8 GB, 160 GB NVMe, about €30 in HEL1.
- Rejected: CAX21 (Arm) would need arm64 images from CI. CCX13 has only 2 dedicated vCPU. Shared vCPU is enough for about 50 users.

**Deploy by tag.**

- (a) CI builds the web and api images on the release and pushes them to GHCR. Coolify only pulls. GHCR storage and bandwidth for container images are free today, with a month's notice before that changes.
- (b) Coolify builds from git. Its deploy API cannot pick a git tag: the `tag` parameter of `POST /deploy` is a Coolify resource tag, and git apps follow a branch. A Next build on the VPS beside Postgres and the telemetry stack could run out of memory on 8 GB.

**Staging.** None; a second Coolify environment on the same VPS (about 2 GB the budget doesn't have); or preview deployments, which need an image and a database per PR.

## Decision Outcome

**Server.** The owner orders whichever of CX33 and CPX32 the Hetzner Console offers that day. If it offers neither, whoever orders stops and asks the owner. Both are x86, so CI builds `linux/amd64` only. A 2 GB swap file is the safety margin. The figures below are estimates. After the first week `docker stats --no-stream` measures them, and only then does each container get a `mem_limit`.

| Container                                                | GB (est.) | Container                     | GB (est.)   |
| -------------------------------------------------------- | --------- | ----------------------------- | ----------- |
| Coolify (app, its Postgres and Redis, realtime, Traefik) | 0.8       | Loki                          | 0.5         |
| Postgres (app, plus a `glitchtip` database)              | 1.0       | Tempo                         | 0.5         |
| api (uvicorn)                                            | 0.5       | Prometheus                    | 0.5         |
| worker (from M3)                                         | 0.5       | Grafana                       | 0.3         |
| web (Next standalone)                                    | 0.4       | GlitchTip                     | 0.25 to 0.5 |
| OS, Docker, Tailscale                                    | 0.5       | Telemetry subtotal (ADR-0007) | about 2.3   |

That is about 6 GB, which leaves about 2 GB for the page cache, image pulls and spikes.

**Deploy, option (a).**

```mermaid
flowchart LR
  A["release-please tag"] --> B["CI builds rrc-web, rrc-api"] --> C["GHCR"] --> D["make vps-deploy"] --> E["Coolify pulls, migrate, start"]
```

release-please creates the tag with `GITHUB_TOKEN`, so an `on: push: tags` workflow never starts. The image jobs run in `release-please.yml` when the action's `release_created` output is true. They build `rrc-web` and `rrc-api` (the worker runs the api image with another command), each tagged with the version. The Dockerfiles take the build args `VERSION` and `GIT_SHA` and set them as env. `service.version` is the git SHA (ADR-0007), and the Settings page shows `VERSION`. The VPS logs in to GHCR with a classic PAT that has only `read:packages`.

Coolify runs one Docker Compose resource from the committed `deploy/compose.vps.yaml`: web, api, the one-shot `migrate`, the worker from M3, Postgres and the telemetry stack. Its `image:` lines read `${RRC_VERSION}`. The web container keeps a named volume for `/data`. `make vps-deploy VERSION=x.y.z` sets that variable through the Coolify API, then calls `POST /api/v1/deploy?uuid=…`. The owner runs it from the Mac over Tailscale, and the first M1 deploy verifies the two calls together. The fallback is one Docker Image app per service, each with `docker_registry_image_tag` set through `PATCH /applications/{uuid}`.

**Domain and TLS.** The app runs on a subdomain of a domain the owner already holds, with an A/AAAA record at the VPS. Only the web service gets an `https://` domain in Coolify, and Traefik renews the Let's Encrypt certificate over port 80. The Hetzner Cloud Firewall opens 80 and 443 only. SSH, the Coolify dashboard and the telemetry UIs are reached over Tailscale.

**Rewrites.** Next rewrites `/api/<group>` to the api over the compose network, so the api has no public port and the session cookie stays first-party. Next 16 writes rewrites into `routes-manifest.json` at build time. `next.config.ts` reads `API_ORIGIN`, which defaults to `http://api:8000`, and `next dev` on the host sets `http://localhost:8000`. `experimental.proxyTimeout` is set above the longest AI call.

**Rollback.** Coolify's rollback button doesn't cover Docker Image and Compose resources, so a rollback is `make vps-deploy VERSION=<previous>`. Migrations follow expand and contract: a release only adds columns and tables, and a later release drops what the code no longer reads, so the previous image still runs on the new schema. Only the one-shot `migrate` service runs `alembic upgrade head`, and the api waits for it. After a rollback the database revision is newer than the image knows, so `migrate` logs a warning and exits 0. A broken migration is fixed forward in a new release.

**Data.** Postgres, the FIT files and the telemetry live on the local NVMe. Hetzner Backups and a `pg_dump` before each deploy are decided in M5 (operations), together with the off-box backup.

**Staging.** None. The CI Playwright smoke, the prod smoke and `verify-release` (ADR-0008) catch what staging would. Any future staging gets no owner `GARMIN_API_KEY` (ADR-0002).

## Consequences

- Deploy and rollback are the same command with a different version, run by the owner from the Mac on the tailnet. No Coolify token sits in GitHub secrets.
- `release-please.yml` grows image jobs and needs `packages: write`.
- Open item: the subdomain name, chosen before the first M1 VPS deploy.

**Environments during the migration.** Until M8 there are two prods. The Mac prod (Next + SQLite, owner only) runs `make deploy VERSION=x.y.z` and is the only process that requests Garmin tokens for the owner's key. The VPS has no Garmin connection for user #1 until M8, and the owner's data reaches it only through the importer. After the first port, a Mac build would rewrite ported groups to an api that the Mac doesn't run. So the Mac prod stays on the last release before the first port, and any later Mac build must set no rewrites. `verify-release` checks only the VPS. At M8 the Mac prod is retired and this paragraph goes.

## More Information

- Hetzner Cloud server pages, fetched 2026-12-07: https://www.hetzner.com/cloud/cost-optimized, https://www.hetzner.com/cloud/regular-performance
- Hetzner Backups and Snapshots, Volumes: https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/, https://docs.hetzner.com/cloud/volumes/overview/
- Coolify docs, fetched 2026-12-07: Docker image deploys https://coolify.io/docs/applications/deployments/docker-image, deploy API https://coolify.io/docs/api-reference/api/operations/deploy-by-tag-or-uuid, rollbacks https://coolify.io/docs/applications/deployments/rollbacks, proxy https://coolify.io/docs/core/networking/proxy/overview
- GitHub Packages billing, fetched 2026-12-07: https://docs.github.com/en/billing/concepts/product-billing/github-packages
- Next.js `rewrites` and `routes-manifest.json`: `node_modules/next/dist/docs` (next 16.4.5).
