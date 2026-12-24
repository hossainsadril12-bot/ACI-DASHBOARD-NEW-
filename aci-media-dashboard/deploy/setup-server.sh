#!/usr/bin/env bash
# Prepares a fresh Ubuntu 24.04 server for the dashboard. Run as root from /opt/media-mind:  bash setup-server.sh
# Safe to run again. It never changes the SSH settings.
set -euo pipefail

HOME_DIR=/opt/media-mind
APP_UID=10001 # the user inside the image

say() { printf '\n== %s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || stop "run this as root."
. /etc/os-release
[ "${ID:-}" = ubuntu ] && [ "${VERSION_ID:-}" = 24.04 ] || stop "this is for Ubuntu 24.04, and this server is ${PRETTY_NAME:-something else}."
# The firewall opens port 22 only. If you came in on another port, it would lock you out.
ssh_connection=${SSH_CONNECTION:-}
ssh_port=${ssh_connection##* }
[ -z "$ssh_port" ] || [ "$ssh_port" = 22 ] || stop "you are connected on SSH port $ssh_port, but the firewall would open only port 22."

export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt_get() { apt-get -o DPkg::Lock::Timeout=300 -y "$@"; }

say "Waiting for the server's own first setup to finish"
if command -v cloud-init >/dev/null; then timeout 300 cloud-init status --wait >/dev/null || true; fi

say "Installing the firewall and automatic security updates"
apt_get update
apt_get install ca-certificates curl ufw unattended-upgrades
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
systemctl enable --now unattended-upgrades

say "Docker"
if docker compose version >/dev/null 2>&1; then
  echo "Already installed."
else
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $VERSION_CODENAME
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  apt_get update
  apt_get install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

say "Swap file (2 GB)"
if [ -n "$(swapon --noheadings --show)" ]; then
  echo "Swap is already on."
else
  if [ ! -f /swapfile ]; then
    fallocate -l 2G /swapfile.new
    chmod 600 /swapfile.new
    mkswap /swapfile.new
    mv /swapfile.new /swapfile
  fi
  swapon /swapfile
fi
if [ -f /swapfile ] && ! grep -q '^/swapfile ' /etc/fstab; then echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi

say "Firewall: only 22 (SSH), 80 and 443 (the site)"
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw default deny incoming
ufw default allow outgoing
ufw --force enable

say "Folders"
mkdir -p "$HOME_DIR"
chmod 755 "$HOME_DIR" # only root may change what root runs here
install -d -m 0700 -o "$APP_UID" -g "$APP_UID" "$HOME_DIR/data" "$HOME_DIR/backups"
if [ ! -f "$HOME_DIR/.env" ]; then
  [ -f "$HOME_DIR/.env.example" ] || stop "$HOME_DIR/.env.example is missing. Copy the whole package to $HOME_DIR and run this again."
  install -m 0600 -o root -g root "$HOME_DIR/.env.example" "$HOME_DIR/.env"
fi
chmod 600 "$HOME_DIR/.env"

say "Done. The server is ready."
echo "Next: fill in $HOME_DIR/.env, then run: bash $HOME_DIR/update.sh media-mind-<version>.tar.gz"
