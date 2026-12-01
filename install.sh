#!/usr/bin/env bash
# One-step installer for the Bella booking site on a fresh Ubuntu 24.04 Droplet.
# Run as root:  bash /opt/bella/deploy/install.sh
set -euo pipefail

APP=/opt/bella
echo "=== Bella booking installer ==="

# --- site address ---
IP=$(curl -s --max-time 5 http://169.254.169.254/metadata/v1/interfaces/public/0/ipv4/address || true)
[ -z "$IP" ] && IP=$(curl -s --max-time 5 https://api.ipify.org || true)
DEFAULT_ADDR="${IP//./-}.sslip.io"
echo
echo "Your server IP: $IP"
read -rp "Site address [press Enter to use $DEFAULT_ADDR]: " ADDR
ADDR=${ADDR:-$DEFAULT_ADDR}
ADDR=${ADDR#https://}; ADDR=${ADDR#http://}; ADDR=${ADDR%/}

# --- admin password ---
while true; do
  read -rsp "Choose an ADMIN password (min 8 characters): " PW; echo
  read -rsp "Type it again: " PW2; echo
  if [ "$PW" != "$PW2" ]; then echo "Passwords do not match, try again."; continue; fi
  if [ ${#PW} -lt 8 ]; then echo "Too short, try again."; continue; fi
  if ! [[ "$PW" =~ ^[A-Za-z0-9@#%^\&*_+=.!-]+$ ]]; then echo "Use only letters, numbers and @ # % ^ & * _ + = . ! - (no spaces or quotes)."; continue; fi
  break
done

echo; echo ">>> Installing Node.js 22 and Caddy (takes 2-4 minutes)..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y >/dev/null
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https ufw >/dev/null
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y nodejs >/dev/null
fi
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y >/dev/null
  apt-get install -y caddy >/dev/null
fi
echo "Node $(node --version) and Caddy installed."

echo ">>> Setting up the app..."
id bella >/dev/null 2>&1 || useradd -r -s /usr/sbin/nologin bella
mkdir -p "$APP/data"
umask 077
cat > "$APP/.env" <<EOF
PORT=3000
ADMIN_PASSWORD=$PW
PUBLIC_URL=https://$ADDR
DATA_DIR=$APP/data
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
EOF
umask 022
chown -R bella:bella "$APP"
git config --global --add safe.directory "$APP" || true
chmod 600 "$APP/.env"

cp "$APP/deploy/bella.service" /etc/systemd/system/bella.service
systemctl daemon-reload
systemctl enable --now bella >/dev/null 2>&1
systemctl restart bella

cat > /etc/caddy/Caddyfile <<EOF
$ADDR {
    encode gzip
    request_body {
        max_size 10MB
    }
    reverse_proxy 127.0.0.1:3000
}
EOF
systemctl restart caddy

ufw allow OpenSSH >/dev/null; ufw allow 80 >/dev/null; ufw allow 443 >/dev/null; ufw --force enable >/dev/null

sleep 3
if systemctl is-active --quiet bella; then
  echo
  echo "=============================================="
  echo " DONE! Your booking site is live (give it ~1 minute for the padlock):"
  echo "   Booking page : https://$ADDR"
  echo "   Admin page   : https://$ADDR/admin"
  echo "=============================================="
else
  echo "Something went wrong. Show this to Claude:"
  journalctl -u bella -n 30 --no-pager
fi
