#!/usr/bin/env bash
# Pull the latest code from GitHub and restart. Run as root: bash /opt/bella/deploy/update.sh
set -e
cd /opt/bella
git config --global --add safe.directory /opt/bella || true
git pull
chown -R bella:bella /opt/bella
systemctl restart bella
echo "Updated and restarted."
