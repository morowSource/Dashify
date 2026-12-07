#!/bin/sh
DIR="${DASHIFY_DIR:-/var/apps/dashify}"
USB="${DASHIFY_USB:-/var/mnt/usb1_1/dashify}"
USBDIR="${USB%/*}"
DATA="${DASHIFY_DATA_DIR:-$USB}"

if [ "${DASHIFY_WAIT_USB:-0}" != "1" ] && ! grep -q " $USBDIR " /proc/mounts 2>/dev/null; then
  DASHIFY_WAIT_USB=1; export DASHIFY_WAIT_USB
  (
    trap '' HUP
    i=0
    while [ $i -lt 20 ]; do
      grep -q " $USBDIR " /proc/mounts 2>/dev/null && break
      sleep 1
      i=$((i+1))
    done
    exec "$0"
  ) &
  echo "dashify: waiting for USB mount ($USBDIR)"
  exit 0
fi
if ! grep -q " $USBDIR " /proc/mounts 2>/dev/null; then DATA="$DIR"; fi

mkdir -p "$DATA"
export DASHIFY_DATA_DIR="$DATA"
export DASHIFY_STATIC="$DIR/static"
export DASHIFY_DB="$DATA/dashify.db"
export DASHIFY_BIND="${DASHIFY_BIND:-0.0.0.0:8080}"
export DASHIFY_HTTPS_BIND="${DASHIFY_HTTPS_BIND:-0.0.0.0:8443}"
export SINGBOX_CONF_DIR="${SINGBOX_CONF_DIR:-/var/apps/sing-box/conf}"
export SINGBOX_BIN="${SINGBOX_BIN:-/var/apps/sing-box/sing-box}"
export RUST_LOG="${RUST_LOG:-dashify=info,tower_http=warn}"
if pidof dashify >/dev/null 2>&1; then
  echo "dashify already running: $(pidof dashify)"
  exit 0
fi
trap '' HUP
"$DIR/dashify" >> "$DIR/dashify.log" 2>&1 &
echo $! > "$DIR/dashify.pid"
echo "dashify pid=$! data=$DATA bind=$DASHIFY_BIND"
