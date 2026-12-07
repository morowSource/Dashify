#!/bin/sh
# Dashify network repair. Run on the router:
#   sh /var/apps/dashify/repair.sh
# It stops sing-box, removes the redirect/NAT state left by vpn.sh, flushes
# conntrack and restarts the panel if needed. It does not need internet.

DIR="${DASHIFY_DIR:-/var/apps/dashify}"

echo "== stop sing-box =="
killall sing-box 2>/dev/null || true

echo "== remove PREROUTING jumps =="
i=0
while iptables -t nat -D PREROUTING -p tcp -j SINGBOX 2>/dev/null; do
  i=$((i+1))
  [ "$i" -ge 20 ] && break
done

echo "== remove UDP/443 reject rules =="
i=0
while iptables -D FORWARD -p udp --dport 443 -j REJECT 2>/dev/null; do
  i=$((i+1))
  [ "$i" -ge 20 ] && break
done

echo "== clear SINGBOX chain =="
iptables -t nat -F SINGBOX 2>/dev/null || true
iptables -t nat -X SINGBOX 2>/dev/null || true

echo "== flush conntrack / route cache =="
if command -v conntrack >/dev/null 2>&1; then
  conntrack -F >/dev/null 2>&1 || true
else
  ip route flush cache 2>/dev/null || true
fi

echo "== restore IPv6 =="
echo 0 > /proc/sys/net/ipv6/conf/all/disable_ipv6 2>/dev/null || true

if [ "${DASHIFY_REPLACE_VPN:-0}" = "1" ] && [ -f "$DIR/vpn.sh" ]; then
  echo "== install corrected vpn.sh =="
  cp "$DIR/vpn.sh" /var/apps/sing-box/vpn.sh
  chmod +x /var/apps/sing-box/vpn.sh
fi

echo "== start panel =="
if ! pidof dashify >/dev/null 2>&1; then
  if [ -x "$DIR/start.sh" ]; then
    "$DIR/start.sh"
  else
    echo "panel start.sh not found at $DIR"
  fi
fi

echo "== done: direct internet should work; VPN is OFF =="
