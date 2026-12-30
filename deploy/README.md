# Provision the VPS

How to take a fresh Contabo server (Ubuntu 24.04) to the point where Coolify can run a compose resource. The owner runs these steps, because each needs a secret or root on the server. The script is `provision.sh` in this folder. Running it twice is safe: a step that is already done is skipped.

```mermaid
flowchart LR
  A["Firewall and secrets"] --> B["provision.sh"] --> C["Bind Coolify to the tailnet"] --> D["SSH over the tailnet"] --> E["Close port 22"]
```

## What you need

1. A Contabo Firewall (Customer Control Panel) attached to the server that allows inbound TCP 22, 80 and 443 and nothing else. It drops all other inbound traffic by default. The Coolify dashboard (8000) and its ports 6001 and 6002 stay closed to the internet from the first minute. Port 22 is closed again in step 4.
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
2. Contabo Customer Control Panel, Firewall, remove the inbound rule for port 22.
3. Check that `nc -vz -G 5 <server-ip> 22` times out and that a new `ssh root@<tailnet-ip>` still works.

If you lock yourself out, add the port 22 rule again in the Control Panel. If SSH itself is broken, the VNC console there reaches the server without it.

## 5. Create the Coolify application, once

`compose.vps.yaml` runs `web`, `api`, the one-shot `migrate` and `db`, the telemetry stack (Grafana, Loki, Tempo and Prometheus) and GlitchTip. The telemetry services mount their configuration from `deploy/telemetry/` with relative paths, so Coolify has to read the repository: pasting the file into a "Docker Compose Empty" service would leave those mounts empty. Its image lines read `${RRC_VERSION}`, so one application serves every release.

1. Add a resource on the local server: "Public Repository", the `https://github.com/…` URL of this repository, branch `main`, build pack "Docker Compose", base directory `/deploy`, compose file `/compose.vps.yaml`. Turn on "Preserve repository during deployment", or the files that the compose file mounts from `deploy/` are not there. The compose file is read from `main` at each deploy, and the images come from the version you deploy. The images on GHCR are still private, which is why the script logs in with the `read:packages` token.
2. Without a domain, the site answers only on the tailnet, at `http://<tailnet-ip>:3000`. Domain: point an A/AAAA record of the app subdomain at the server, then give only the `web` service that domain with `https://` (container port 3000). Traefik gets the certificate over ports 80 and 443. The other services get no domain and the file publishes no ports for them, except Grafana (see Telemetry).
3. Environment variables of the application. Use only letters and digits in the passwords, because `POSTGRES_PASSWORD` ends up inside a database URL:
   - `POSTGRES_PASSWORD`: `openssl rand -hex 24`
   - `DASHBOARD_PASSWORD`: `openssl rand -hex 24`. Keep it to yourself: friends will get their own accounts.
   - `AUTH_SECRET`: `openssl rand -hex 32`. Leave this and `DASHBOARD_PASSWORD` set for good, even after user accounts ship. A rollback to an image from before the accounts would let everyone in without them.
   - `GRAFANA_ADMIN_PASSWORD`: `openssl rand -hex 24`
   - `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`: optional, for the 5xx alert (see Alerts). Create the bot with BotFather, send it a message, and read the chat id from `https://api.telegram.org/bot<token>/getUpdates`.
   - `TAILNET_IP`: the output of `tailscale ip -4` on the server
   - `ENCRYPTION_KEYS`: one key, made as in Encryption keys below
   - `SECRET_KEY`: `openssl rand -hex 32` (GlitchTip)
   - `GLITCHTIP_DB_PASSWORD`: `openssl rand -hex 24`. The `db` service needs it on a fresh volume, to create the GlitchTip role.
   - `SENTRY_DSN_WEB` and `SENTRY_DSN_API`: leave them unset until the GlitchTip projects exist (see GlitchTip). Errors are not sent while they are empty.
   - `RRC_VERSION`: a released version such as `0.10.0` for the first run. `make vps-deploy` sets it after that.
4. Do not add a Garmin key. The server makes no Garmin requests, and the Mac prod stays the only process that asks Garmin for tokens until M8.
5. Enable the API in the Coolify settings and create a token with the abilities `write` and `deploy`. A token with only `read` and `deploy` cannot set `RRC_VERSION`.

On the Mac, keep these in your shell profile or a password manager, never in the repository or in GitHub secrets:

```bash
export COOLIFY_URL=http://<tailnet-ip>:8000
export COOLIFY_TOKEN=<the token>
export COOLIFY_RESOURCE_UUID=<the uuid of the application, in its URL>
```

## Encryption keys

The api encrypts provider keys, such as a friend's Garmin key, before it writes them to Postgres. It takes the encryption keys from `ENCRYPTION_KEYS`. Without that variable the site still runs, and only saving or reading a provider key fails.

Generate a key on the Mac:

```bash
openssl rand -base64 32 | tr '+/' '-_'
```

Keep it in your password manager and in the environment variables of the Coolify application, never in the repository. If you lose every key, each friend has to enter their provider key again.

To rotate the key:

1. Generate a new key. In Coolify set `ENCRYPTION_KEYS` to `<new>,<old>`, with the new key first, deploy, and wait until the deploy finishes.
2. On the server, run `docker exec $(docker ps -qf name=api-) python -m app.rotate_keys`. It prints how many rows it re-encrypted.
3. If it exited 0, remove the old key in Coolify, deploy again, and run the same command once more. It now has only the new key, so exit 0 proves that no row still needs the old one. If it fails, set `<new>,<old>` again and go back to step 2.
4. Only then delete the old key from your password manager, and only when no database backup from before the rotation is left.

## Telemetry

Web and api send traces, logs and metrics straight to Tempo, Loki and Prometheus over the compose network, with the per-signal variables in `compose.vps.yaml`. Logs and traces are kept for 14 days. Only Grafana is reachable, at `http://<tailnet-ip>:3002` from a machine on the tailnet, as `admin` with `GRAFANA_ADMIN_PASSWORD`. Loki, Tempo and Prometheus publish no port, and none has a Coolify domain.

The `grafana-prod` MCP server in `.mcp.json` reads it with a Viewer token, and every write tool is denied for it in `.claude/settings.json`. After the first deploy, create the token in Grafana (Administration, Users and access, Service accounts, role Viewer) and keep it on the Mac:

```bash
export GRAFANA_PROD_TOKEN=<the Viewer token>
export GRAFANA_PROD_URL=http://<tailnet-name-of-the-server>:3002   # default: http://rrc-vps:3002
```

### Alerts

Grafana loads one alert rule, one contact point and the notification policy from `deploy/telemetry/grafana/provisioning/alerting/`, so they survive a redeploy. The rule "HTTP 5xx rate above 2%" runs every minute. It fires when the share of `rrc-web` or `rrc-api` server spans with a status from 500 to 599 stays above 2% for 5 minutes. Telegram then gets one message naming the service and the share, and a resolved message when it drops. The threshold is a starting value, tuned in M5. With no traffic there is no data and the rule stays quiet. Smoke requests carry `X-Synthetic: 1`, but that header is not a span attribute here, so they are counted.

The bot token and the chat id are read from `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in the Grafana container, never from a file in the repository. If they are unset or wrong, Grafana still starts, the rule still fires and the Grafana log shows `Notify for alerts failed`.

Grafana cannot tell you that the whole server is down, so create a monitor from outside (UptimeRobot or Better Stack, both have a free plan):

- type: HTTP(s), URL `https://<subdomain>/login`, expect status 200
- check every 5 minutes, alert after two failed checks in a row
- send the alert to your own email or Telegram

Request counts for the 5xx alert come from Tempo, which derives `traces_spanmetrics_calls_total` from the spans and writes it to Prometheus. Filter on `span_kind="SPAN_KIND_SERVER"`. The status code is the label `http_response_status_code` for `rrc-api` and `http_status_code` for `rrc-web`, because the web still sends the old attribute name.

## GlitchTip

GlitchTip (error tracking) runs as one container, web and worker together, on its own `glitchtip` database in the same Postgres as the app. The init script `postgres-init/10-glitchtip.sh` creates its role and database when the data volume is first created, and removes the right to connect to the app's database `rrc` from every other role. It uses Postgres for its queue, cache and sessions, so there is no Valkey. It is reachable only at `http://<tailnet-ip>:3003` (Coolify's dashboard holds port 8000 on the host), and has no Coolify domain.

Optional variables: `GLITCHTIP_DOMAIN` (default `http://<TAILNET_IP>:3003`; the DSN hosts and invitation links start with it), `GLITCHTIP_EMAIL_URL` (default `consolemail://`: emails are printed in the container log) and `GLITCHTIP_FROM_EMAIL`.

On a data volume that already exists the init script does not run. After the deploy recreates `db`, create the role and database once from the server:

```bash
docker exec $(docker ps -qf name=db-) sh /docker-entrypoint-initdb.d/10-glitchtip.sh
```

Then restart the `glitchtip` service. The `db` service now starts with `max_locks_per_transaction=512`, which GlitchTip's partitioned tables need, so that first deploy restarts the database too.

First use, once the stack is up:

1. Open `http://<tailnet-ip>:3003` and register. Registration closes after the first user.
2. Create an organization and two projects, one for `rrc-web` (platform Next.js) and one for `rrc-api` (platform Python). Open each project's settings for its DSN.
3. In Coolify set `SENTRY_DSN_WEB` and `SENTRY_DSN_API` to those DSNs with the host replaced by the internal one: `http://<key>@glitchtip:8000/<project id>`. Web and api read them at runtime, so a redeploy is enough. The browser reaches GlitchTip through the app's own `/api/monitoring` route.
4. The `glitchtip` MCP server needs HTTPS: it is off until `GLITCHTIP_DOMAIN` is an `https` address and `GLITCHTIP_ENABLE_MCP` is `True`. The `glitchtip` entry in `.mcp.json` then reads errors with an API token sent as `Authorization: Bearer <token>`. Create the token in GlitchTip, in your profile under Auth Tokens, with the read scopes only (`project:read`, `team:read`, `event:read`, `org:read`, `member:read`): such a token is refused by `update_issue` even if the deny line were removed. Keep it on the Mac:

```bash
export GLITCHTIP_TOKEN=<the token>
export GLITCHTIP_URL=http://<tailnet-name-of-the-server>:3003   # default: http://rrc-vps:3003
```

The server offers 17 tools. Only `update_issue` changes anything, and `.claude/settings.json` denies it. Check that list again when you upgrade GlitchTip.

## Deploy and roll back

```bash
make vps-deploy VERSION=0.10.0 DRY_RUN=1   # checks the tag, prints the two Coolify calls, sends nothing
make vps-deploy VERSION=0.10.0
```

The release workflow must have pushed `rrc-web` and `rrc-api` for that version to `ghcr.io` first. Without `VERSION` the newest tag is used. A rollback is the same command with the previous version. Migrations only add, so the older image still runs on the newer schema, and its `migrate` service logs "Database is at revision … which this image does not know" and exits 0.

`migrate` runs once per deploy and then exits, which is its job. To check the file offline, run `RRC_VERSION=0.0.0 docker compose -f deploy/compose.vps.yaml config -q`.

## Create the owner user

Do this once, after the first deploy of a release that has user accounts. From the Mac, over the tailnet:

```bash
ssh -t root@<tailnet-ip> 'docker exec -it $(docker ps -qf name=api-) python -m app.identity.cli create-user --email <email> --role owner'
```

It asks for the password (12 to 128 characters) without showing it. There is no command that changes a password yet, so save it in your password manager before you type it.

The tester account, which `verify-release` signs in as, is a member with the tester mark:

```bash
ssh -t root@<tailnet-ip> 'docker exec -it $(docker ps -qf name=api-) python -m app.identity.cli create-user --email <email> --role member --tester'
```

For a script, `--password-stdin` reads the password as one line of input (use `docker exec -i`), and `--if-missing` exits 0 without changes when the user is already there. The password is never an argument.

## Import the owner's data

This copies the owner's `dashboard.layout` and `charts.prefs` settings from the Mac prod into the server's database, then gives the tester the same copy. It needs both accounts from the section above. You can run both commands again. A new import replaces the server's values with the ones in your file, and the refresh then copies them to the tester.

```mermaid
flowchart LR
  A["Back up on the Mac"] --> B["Keep only the two settings"] --> C["Copy into the api container"] --> D["Import, refresh, delete"]
```

A backup holds all your health data and the cached Garmin token, so it stays on the Mac. Only a small file with the two settings goes to the server.

1. On the Mac, open Settings and click "Back up now". The card shows the file name, and the file is in `backups/` in the project folder. Do not copy the live database file: it can miss recent changes.
2. In the project folder, copy the two settings into a new file:

   ```bash
   rm -f backups/owner-settings.db
   sqlite3 backups/owner-settings.db "ATTACH 'backups/garmin-<date>-<time>.db' AS backup;
     CREATE TABLE main.settings AS SELECT key, value FROM backup.settings WHERE key IN ('dashboard.layout', 'charts.prefs');"
   ```

3. Copy that file to the server over Tailscale, then into the api container:

   ```bash
   scp backups/owner-settings.db root@<tailnet-ip>:/root/owner-settings.db
   ssh root@<tailnet-ip>
   API=$(docker ps -qf name=api-)
   docker cp /root/owner-settings.db $API:/tmp/owner-settings.db
   docker exec -u 0 $API chown app /tmp/owner-settings.db
   ```

   `docker cp` keeps the owner of the file, and the api runs as the user `app`, so without the `chown` it may not be able to read it.

4. In the same shell, run the importer and then the refresh:

   ```bash
   docker exec $API python -m app.identity.import_owner /tmp/owner-settings.db
   docker exec $API python -m app.identity.refresh_tester
   ```

   The first prints how many settings it imported, and the second prints `Tester refreshed.` The refresh replaces the tester's settings and deletes any provider connection the tester has. The tester's email, password and sessions stay.

5. Delete the file from the container and from the server, and from any temporary folder you put it in on the way. The first line finds the container again, in case the SSH session dropped:

   ```bash
   API=$(docker ps -qf name=api-)
   docker exec -u 0 $API rm /tmp/owner-settings.db
   rm /root/owner-settings.db
   ```

## Next

The first live deploy, the prod smoke and the prod secrets come in the live deploy issue.
