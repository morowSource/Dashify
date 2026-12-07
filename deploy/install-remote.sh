#!/bin/sh
# Run on the router after files are copied to /var/apps/dashify
set -eu
DIR=/var/apps/dashify
USB=/var/mnt/usb1_1
mkdir -p "$DIR" "$USB/dashify"
chmod +x "$DIR/dashify" "$DIR/start.sh" 2>/dev/null || true
PID="$(pidof dashify 2>/dev/null || true)"
if [ -n "$PID" ]; then
  kill $PID 2>/dev/null || true
  sleep 2
fi
"$DIR/start.sh"
sleep 1
pidof dashify >/dev/null 2>&1 && echo "OK: dashify started" || { echo "FAILED"; tail -40 "$DIR/dashify.log" 2>/dev/null; exit 1; }
