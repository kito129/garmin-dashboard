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

## Next

The app stack (`deploy/compose.vps.yaml`) and `make vps-deploy` come in their own issue.
