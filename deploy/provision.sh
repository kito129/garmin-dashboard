#!/usr/bin/env bash
# Brings a fresh Ubuntu server to the point where Coolify can run a compose resource: swap, Docker, Tailscale,
# Coolify and a GHCR login. Safe to run again: a step that is already done is skipped. Run it as root on the server,
# with the secrets in the environment (see deploy/README.md):
#   TS_AUTHKEY  Tailscale auth key
#   GHCR_PAT    GitHub personal access token (classic) with read:packages
# Optional: GHCR_USER (default kito129), SWAP_SIZE (default 2G), DRY_RUN=1 (print each step, change nothing).
set -euo pipefail

GHCR_USER="${GHCR_USER:-kito129}"
SWAP_SIZE="${SWAP_SIZE:-2G}"
SWAPFILE=/swapfile
BIND_CONF=/etc/sysctl.d/99-rrc-nonlocal-bind.conf
DRY_RUN="${DRY_RUN:-}"

# Checked first, so a missing secret stops the run before anything changes.
missing=0
for name in TS_AUTHKEY GHCR_PAT; do
  if [ -z "${!name:-}" ]; then
    echo "error: $name is not set" >&2
    missing=1
  fi
done
[ "$missing" -eq 0 ] || exit 1

if [ -z "$DRY_RUN" ] && [ "$(id -u)" -ne 0 ]; then
  echo "error: run as root" >&2
  exit 1
fi

# run <text to show> <command...>: prints the text and runs the command, or only prints it in a dry run.
# The text never holds a secret, so write the variable name there, not its value.
run() {
  local shown="$1"
  shift
  if [ -n "$DRY_RUN" ]; then
    echo "[dry run] $shown"
  else
    echo "==> $shown"
    "$@"
  fi
}

skip() {
  echo "-- skip: $1"
}

swap_ready() {
  grep -qx "$SWAPFILE" < <(swapon --show=NAME --noheader 2>/dev/null)
}

setup_swap() {
  if swap_ready; then
    skip "swap file $SWAPFILE is active"
    return
  fi
  if [ ! -f "$SWAPFILE" ]; then
    run "create a $SWAP_SIZE swap file at $SWAPFILE" fallocate -l "$SWAP_SIZE" "$SWAPFILE"
    run "restrict $SWAPFILE to root" chmod 600 "$SWAPFILE"
    run "format $SWAPFILE as swap" mkswap "$SWAPFILE"
  fi
  run "enable swap on $SWAPFILE" swapon "$SWAPFILE"
  if grep -qs "^$SWAPFILE " /etc/fstab; then
    skip "/etc/fstab already lists $SWAPFILE"
  else
    run "add $SWAPFILE to /etc/fstab" bash -c "echo '$SWAPFILE none swap sw 0 0' >> /etc/fstab"
  fi
}

install_docker() {
  if command -v docker >/dev/null 2>&1; then
    skip "docker is installed"
    return
  fi
  run "install Docker with get.docker.com" bash -c 'curl -fsSL https://get.docker.com | sh'
}

join_tailnet() {
  if ! command -v tailscale >/dev/null 2>&1; then
    run "install Tailscale" bash -c 'curl -fsSL https://tailscale.com/install.sh | sh'
  fi
  if tailscale ip -4 >/dev/null 2>&1; then
    skip "this server is already on the tailnet"
    return
  fi
  run "join the tailnet with TS_AUTHKEY" tailscale up --auth-key="$TS_AUTHKEY"
}

install_coolify() {
  if docker inspect coolify >/dev/null 2>&1; then
    skip "the coolify container exists"
    return
  fi
  run "install Coolify" bash -c 'curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash'
}

# Containers publish ports on the tailnet address, which may not exist yet when Docker starts them after a reboot.
allow_tailnet_bind() {
  if [ -f "$BIND_CONF" ]; then
    skip "$BIND_CONF exists"
    return
  fi
  run "let services bind to the tailnet address before it is up" \
    bash -c "echo 'net.ipv4.ip_nonlocal_bind = 1' > $BIND_CONF && sysctl -q -p $BIND_CONF"
}

# Logging in again is harmless and refreshes the token, so this step has no skip.
login_ghcr() {
  if [ -n "$DRY_RUN" ]; then
    echo "[dry run] log in to ghcr.io as $GHCR_USER with GHCR_PAT"
    return
  fi
  echo "==> log in to ghcr.io as $GHCR_USER with GHCR_PAT"
  printf '%s' "$GHCR_PAT" | docker login ghcr.io -u "$GHCR_USER" --password-stdin
}

setup_swap
install_docker
join_tailnet
allow_tailnet_bind
install_coolify
login_ghcr
echo "Done. Next: bind the Coolify dashboard to the tailnet address (deploy/README.md, step 3)."
