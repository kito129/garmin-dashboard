# Provision the VPS

How to take a fresh Hetzner server (Ubuntu 24.04) to the point where Coolify can run a compose resource. The owner runs these steps, because each needs a secret or root on the server. The script is `provision.sh` in this folder. Running it twice is safe: a step that is already done is skipped.

```mermaid
flowchart LR
  A["Firewall and secrets"] --> B["provision.sh"] --> C["Bind Coolify to the tailnet"] --> D["SSH over the tailnet"] --> E["Close port 22"]
```

## What you need

1. A Hetzner Cloud Firewall on the server that allows inbound 22, 80 and 443 and nothing else. The Coolify dashboard (8000) and its ports 6001 and 6002 stay closed to the internet from the first minute. Port 22 is closed again in step 4.
2. A Tailscale auth key: Tailscale admin console, Settings, Keys, "Generate auth key". Make it one-off and give it a short expiry. Do not make it reusable.
3. A GitHub personal access token (classic) with only the `read:packages` scope, for pulling the release images from `ghcr.io`.
4. The Mac signed in to the same tailnet.

## 1. Run the script

Copy it to the server and enter the secrets without leaving them in the shell history:

```bash
scp deploy/provision.sh root@<server-ip>:
ssh root@<server-ip>
read -rs TS_AUTHKEY && export TS_AUTHKEY
read -rs GHCR_PAT && export GHCR_PAT
DRY_RUN=1 bash provision.sh   # prints each step and changes nothing
bash provision.sh
```

Without `TS_AUTHKEY` or `GHCR_PAT` the script names the missing variable and exits 1 before it changes anything. `GHCR_USER` (default `kito129`) and `SWAP_SIZE` (default `2G`) can be set the same way. The auth key shows in the process list while `tailscale up` runs, which is why it should be one-off.

## 2. Check each step

| Step      | Proof                                                                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------- |
| Swap      | `swapon --show` lists `/swapfile` with 2G, `grep swapfile /etc/fstab` prints one line, `free -h` shows 2.0Gi of swap    |
| Docker    | `docker run --rm hello-world` prints "Hello from Docker!"                                                               |
| Tailscale | `tailscale ip -4` prints a `100.x.y.z` address, and the server is listed in `tailscale status` and in the admin console |
| Coolify   | `docker ps --format '{{.Names}}'` lists `coolify`, `coolify-db` and `coolify-redis`, all healthy                        |
| GHCR      | `grep -c ghcr.io /root/.docker/config.json` prints `1`                                                                  |

Run `bash provision.sh` again: the swap, Docker, tailnet and Coolify steps print `skip` and the script exits 0. The GHCR login runs again on purpose, which refreshes the token.

## 3. Bind the dashboard to the tailnet address only

Coolify listens on port 8000 of every interface, and the first visitor creates the admin account. Do not open the dashboard before this step is done. Coolify loads `/data/coolify/source/docker-compose.custom.yml` and keeps it across updates. On the server:

```bash
TS_IP=$(tailscale ip -4)
cat > /data/coolify/source/docker-compose.custom.yml <<EOF
services:
  coolify:
    ports: !override
      - "${TS_IP}:8000:8080"
      - "${TS_IP}:6001:6001"
      - "${TS_IP}:6002:6002"
EOF
cd /data/coolify/source
docker compose --env-file .env -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.custom.yml config > /dev/null && echo valid
curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash
```

Re-running the Coolify installer applies the file. It is the way the Coolify docs describe.

Checks:

- On the server, `ss -tlnp | grep -E ':(8000|6001|6002) '` lists only the `100.x.y.z` address, never `0.0.0.0`.
- From the Mac, `curl -sI http://<tailnet-ip>:8000` answers (a `200` or a redirect to `/login`).
- From a host outside the tailnet, `curl -m 5 http://<server-ip>:8000` times out.

Only now open `http://<tailnet-ip>:8000` from the Mac and create the admin account. The `coolify-proxy` container appears once the dashboard has validated its own server.

## 4. Close port 22

1. From the Mac, `ssh root@<tailnet-ip>` works. Keep that session open.
2. Hetzner Console, Firewalls, remove the inbound rule for port 22.
3. Check that `nc -vz -G 5 <server-ip> 22` times out and that a new `ssh root@<tailnet-ip>` still works.

If you lock yourself out, the Hetzner web console reaches the server without SSH.

## 5. Create the Coolify resource, once

The app stack is `compose.vps.yaml` in this folder: `web`, `api`, the one-shot `migrate` and `db`. Its image lines read `${RRC_VERSION}`, so one resource serves every release.

1. In the Coolify dashboard, add a Docker Compose resource ("Docker Compose Empty") on the local server and paste the contents of `compose.vps.yaml`.
2. Domain: point an A/AAAA record of the app subdomain at the server, then give only the `web` service that domain with `https://` (container port 3000). Traefik gets the certificate over ports 80 and 443. `api` and `db` get no domain and the file publishes no ports for them.
3. Environment variables of the resource. Use only letters and digits in the passwords, because `POSTGRES_PASSWORD` ends up inside a database URL:
   - `POSTGRES_PASSWORD`: `openssl rand -hex 24`
   - `DASHBOARD_PASSWORD`: the password the beta friends sign in with
   - `AUTH_SECRET`: `openssl rand -hex 32`
   - `RRC_VERSION`: a released version such as `0.10.0` for the first run. `make vps-deploy` sets it after that.
4. Do not add a Garmin key. The server makes no Garmin requests, and the Mac prod stays the only process that asks Garmin for tokens until M8.
5. Enable the API in the Coolify settings and create a token with the abilities `write` and `deploy`. A token with only `read` and `deploy` cannot set `RRC_VERSION`.

On the Mac, keep these in your shell profile or a password manager, never in the repository or in GitHub secrets:

```bash
export COOLIFY_URL=http://<tailnet-ip>:8000
export COOLIFY_TOKEN=<the token>
export COOLIFY_RESOURCE_UUID=<the uuid in the resource's URL>
```

## Deploy and roll back

```bash
make vps-deploy VERSION=0.10.0 DRY_RUN=1   # checks the tag, prints the two Coolify calls, sends nothing
make vps-deploy VERSION=0.10.0
```

The release workflow must have pushed `rrc-web` and `rrc-api` for that version to `ghcr.io` first. Without `VERSION` the newest tag is used. A rollback is the same command with the previous version. Migrations only add, so the older image still runs on the newer schema, and its `migrate` service logs "Database is at revision … which this image does not know" and exits 0.

`migrate` runs once per deploy and then exits, which is its job. To check the file offline, run `RRC_VERSION=0.0.0 docker compose -f deploy/compose.vps.yaml config -q`.

## Next

The first live deploy, the prod smoke and the prod secrets come in the live deploy issue.
