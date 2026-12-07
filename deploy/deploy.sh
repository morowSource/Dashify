#!/bin/sh
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${ROUTER_HOST:-192.168.0.1}"
PORT="${ROUTER_PORT:-2222}"
echo "== build =="
"$ROOT/deploy/build-mips.sh"
echo "== transfer =="
ssh -p "$PORT" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null "root@$HOST" "mkdir -p /var/apps/dashify /var/mnt/usb1_1/dashify"
tar -C "$ROOT/out/dashify" -cf - . | ssh -p "$PORT" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null "root@$HOST" "tar -C /var/apps/dashify -xf -"
echo "== start =="
ssh -p "$PORT" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null "root@$HOST" "sh /var/apps/dashify/install-remote.sh"
echo "== done: http://$HOST:8080/ =="
