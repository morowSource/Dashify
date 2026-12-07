#!/bin/sh
DIR="${DASHIFY_DIR:-/var/apps/dashify}"
USB="${DASHIFY_USB:-/var/mnt/usb1_1/dashify}"
DATA="${DASHIFY_DATA_DIR:-$USB}"
USBDIR="${USB%/*}"
if [ ! -d "$USBDIR" ]; then DATA="$DIR"; fi
mkdir -p "$DATA"
export DASHIFY_DATA_DIR="$DATA"
export DASHIFY_STATIC="$DIR/static"
export DASHIFY_DB="$DATA/dashify.db"
export DASHIFY_BIND="${DASHIFY_BIND:-0.0.0.0:8080}"
export SINGBOX_CONF_DIR="${SINGBOX_CONF_DIR:-/var/apps/sing-box/conf}"
export SINGBOX_BIN="${SINGBOX_BIN:-/var/apps/sing-box/sing-box}"
export RUST_LOG="${RUST_LOG:-dashify=info,tower_http=warn}"
if pidof dashify >/dev/null 2>&1; then
  echo "dashify already running: $(pidof dashify)"
  exit 0
fi
# nohup is absent in this busybox; ignored SIGHUP is inherited across exec
trap '' HUP
"$DIR/dashify" >> "$DIR/dashify.log" 2>&1 &
echo $! > "$DIR/dashify.pid"
echo "dashify pid=$! data=$DATA bind=$DASHIFY_BIND"
