---
status: proposed
date: 2026-12-07
decision-makers: owner
---

# 0004: Hosting and deploy

## Context and Problem

The owner chose one Hetzner Cloud VPS with 8 GB of RAM, managed with Coolify (2026-12-02). It runs the Next.js web, the FastAPI api, the Procrastinate worker and Postgres, plus Grafana, Loki, Tempo, Prometheus and GlitchTip, which are reachable only over Tailscale (ADR-0007). Releases come from release-please tags. The Mac prod (Next + SQLite, `make deploy`) keeps running until M8. Still open: the server type and RAM budget, how a tag reaches the VPS, staging, the domain, rollback with forward-only Alembic migrations, and where the data lives.

## Considered Options

**Server type** (EU prices excl. VAT, hetzner.com on 2026-12-07)

- CX33: 4 shared x86 vCPU, 8 GB, 80 GB NVMe, €8.99, NBG1 or HEL1. Listed as unavailable; CX and CAX have been out of stock since about 2026-06-26.
- CPX32: 4 shared AMD vCPU, 8 GB, 160 GB NVMe, €30.49 in HEL1 or €35.99 in NBG1. Orderable.
- Rejected: CAX21 (Arm, €10.99, also unavailable) would need arm64 images from CI. CCX13 (€36.99 or more) has only 2 dedicated vCPU and is unavailable too. Shared vCPU is enough for about 50 users.

**Deploy by tag**

- (a) CI builds the web and api images on the release and pushes them to GHCR. Coolify only pulls. GHCR storage and bandwidth are free today, with a month's notice before that changes. The Free plan's 500 MB storage and 1 GB transfer apply to the other package types.
- (b) Coolify builds from git. Its deploy API cannot pick a git tag: the `tag` parameter of `POST /deploy` is a Coolify resource tag, and git apps follow a branch. A Next build would run on the VPS beside Postgres and the telemetry stack, which risks running out of memory on 8 GB.

**Staging**

- None.
- A second Coolify environment on the same VPS. It runs web, api, worker and Postgres again, about 2 GB that the budget below doesn't have.
- Preview deployments. Each PR needs an image and a database, which is too much for one developer.

**Data disk**

- Local NVMe plus Hetzner Backups.
- A Hetzner Volume. Hetzner Backups and snapshots skip Volumes, Volumes have no snapshots of their own, and they cap at 5,000 sustained IOPS.

## Decision Outcome

**Server.** CX33 if the Console lets the owner order it on the day, otherwise CPX32 in HEL1. Either has x86 CPUs, so CI builds `linux/amd64` only. One 2 GB swap file is a safety margin. Each container gets a `mem_limit` from this budget. **All figures are estimates**, measured with `docker stats --no-stream` after the first week, and the numbers go into this ADR:

| Container                                                | GB (est.) | Container                                              | GB (est.) |
| -------------------------------------------------------- | --------- | ------------------------------------------------------ | --------- |
| Coolify (app, its Postgres and Redis, realtime, Traefik) | 0.8       | Loki                                                   | 0.4       |
| Postgres (app, plus a `glitchtip` database)              | 1.0       | Tempo                                                  | 0.4       |
| api (uvicorn)                                            | 0.5       | Prometheus                                             | 0.4       |
| worker (Procrastinate, FIT parsing)                      | 0.5       | Grafana                                                | 0.2       |
| web (Next standalone)                                    | 0.4       | GlitchTip all-in-one plus Valkey                       | 0.7       |
| OS, Docker, Tailscale                                    | 0.5       | Log and trace shipper (Alloy or a collector, ADR-0007) | 0.2       |

That is about 6 GB, which leaves about 2 GB for the page cache, image pulls and spikes.

**Deploy, option (a).** release-please creates the tag with `GITHUB_TOKEN`, so an `on: push: tags` workflow never starts. The image jobs run in `release-please.yml`: the action's step gets an `id`, and the jobs run when its `release_created` output is true, using `tag_name` (its format depends on ADR-0005). They build two images, `rrc-web` and `rrc-api` (the worker runs the api image with another command), each tagged with the version. The Dockerfiles take `ARG VERSION` and `ARG GIT_SHA` and set them as env, so `service.version` (ADR-0007) and the Settings page read them. Coolify's `SOURCE_COMMIT` is not used, because it doesn't exist for images built in CI. The VPS logs in to GHCR with a classic PAT that has only `read:packages`. A cleanup step keeps the last 10 versions of each image.

Coolify runs one Docker Compose resource whose `image:` lines read `${RRC_VERSION}`. `make vps-deploy VERSION=x.y.z` sets that variable through the Coolify API, then calls `POST /api/v1/deploy?uuid=…`. No Coolify page shows these two calls together, so the first M1 deploy verifies them. The fallback is three Docker Image apps, each with `docker_registry_image_tag` set through `PATCH /applications/{uuid}`.

**Domain and TLS.** The owner's domain points an A/AAAA record at the VPS. In Coolify, only the web service gets an `https://` domain, and Traefik (Coolify's default proxy) requests and renews the Let's Encrypt certificate over port 80. Next rewrites `/api/<group>` to the api over the compose network, so the api has no public port and the session cookie stays first-party. One check for M1. If Next 16 fixes rewrite destinations at build time, the image bakes in the api URL, so it must be the compose service name (`http://api:8000`), the same locally and on Coolify. The Hetzner Cloud Firewall opens 80 and 443 only. SSH, the Coolify dashboard and the telemetry UIs are reached over Tailscale.

**Rollback.** Coolify's rollback button doesn't cover Docker Image and Compose resources, so a rollback is `make vps-deploy VERSION=<previous>`. Migrations follow expand and contract: a release only adds columns and tables, and a later release drops what the code no longer reads. The previous image therefore still runs on the new schema. Exactly one process runs `alembic upgrade head`, a one-shot `migrate` service that the api waits for. The worker never runs it. After a rollback the database revision is newer than the image knows, so `migrate` logs a warning and exits 0 instead of failing with "Can't locate revision". A migration that breaks is fixed forward in a new release. The deploy command takes a `pg_dump` first, as `snapshot-prod` does today, and restoring it is the last resort.

**Data.** Postgres, the FIT files and the telemetry live on the local NVMe. Hetzner Backups (about 20 % of the server price, 7 daily images) is the extra layer for a lost server. It is a disk image taken while Postgres runs, not a consistent database backup, so the real backup is the off-box `pg_dump` decided in M5 (operations). A Volume for the FIT files is added only if the disk runs short, with its own backup.

**Staging.** None. The CI Playwright smoke against compose, the prod smoke as `tester` and `verify-release` (ADR-0008) catch what staging would. Any future staging gets no owner `GARMIN_API_KEY` (ADR-0002).

## Consequences

- Deploy and rollback are the same command with a different version, run by the owner from the Mac on the tailnet. No Coolify token sits in GitHub secrets.
- `release-please.yml` grows image jobs and needs `packages: write`. Two Dockerfiles bake in the version.
- **Open choices for the owner:** CX33 or CPX32 on the day of ordering; the domain name; whether CI also triggers the deploy, which needs either the Coolify API on the public internet behind a token or the runner joining the tailnet through Tailscale's GitHub Action with an ephemeral key.

**Environments during the migration.** Until M8 there are two prods. The Mac prod (Next + SQLite, owner only) runs `make deploy VERSION=x.y.z` as today, and stays the only process that requests Garmin tokens for the owner's key. The VPS runs the new stack, with friends from M5 and no `GARMIN_API_KEY`. Every release deploys to the VPS. The owner also deploys it to the Mac when it changes something the Mac prod uses. `verify-release` checks only the VPS. At M8 the Mac prod is retired and this paragraph goes.

## More Information

- Hetzner Cloud server pages (cost-optimized, regular-performance, general-purpose), fetched 2026-12-07: https://www.hetzner.com/cloud/cost-optimized, https://www.hetzner.com/cloud/regular-performance
- Hetzner Cloud pricing 2026 (bitdoze, updated 2026-10-20; CX33 €8.49, CPX32 €35.49, Volumes €0.0572/GB, Backups about 20 %): https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/
- Hetzner Backups and Snapshots (last changed 2026-09-03), Volumes (last changed 2023-08-01): https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/, https://docs.hetzner.com/cloud/volumes/overview/
- Coolify docs, fetched 2026-12-07: Docker image deploys https://coolify.io/docs/applications/deployments/docker-image, deploy API https://coolify.io/docs/api-reference/api/operations/deploy-by-tag-or-uuid, rollbacks https://coolify.io/docs/applications/deployments/rollbacks, `SOURCE_COMMIT` https://coolify.io/docs/applications/configuration/advanced, GitHub Actions https://coolify.io/docs/applications/sources/github/actions, proxy https://coolify.io/docs/core/networking/proxy/overview
- GitHub Packages billing, fetched 2026-12-07: https://docs.github.com/en/billing/concepts/product-billing/github-packages
- GlitchTip memory (512 MB minimum, about 2 GB with Valkey), Railway and SSD Nodes guides found 2026-12-07: https://railway.com/deploy/glitchtip-railway
