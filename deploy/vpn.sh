#!/bin/sh
# Corrected sing-box on/off script for the Gingle 804GW-DG.
# Install: cp vpn.sh /var/apps/sing-box/vpn.sh && chmod +x /var/apps/sing-box/vpn.sh
# Usage:   sh /var/apps/sing-box/vpn.sh on|off

SB=/var/apps/sing-box/sing-box
CONF=/var/apps/sing-box/conf
LAN=192.168.0.0/24
REDIRECT_PORT=12345

remove_one() {
    # remove one rule, return 0 if removed
    "$@" 2>/dev/null
}

off() {
    killall sing-box 2>/dev/null || true

    i=0
    while remove_one iptables -t nat -D PREROUTING -p tcp -j SINGBOX; do
        i=$((i+1)); [ "$i" -ge 30 ] && break
    done
    i=0
    while remove_one iptables -D FORWARD -p udp --dport 443 -j REJECT; do
        i=$((i+1)); [ "$i" -ge 30 ] && break
    done

    iptables -t nat -F SINGBOX 2>/dev/null || true
    iptables -t nat -X SINGBOX 2>/dev/null || true

    if command -v conntrack >/dev/null 2>&1; then
        conntrack -F >/dev/null 2>&1 || true
    else
        ip route flush cache 2>/dev/null || true
    fi
    echo 0 > /proc/sys/net/ipv6/conf/all/disable_ipv6 2>/dev/null || true
    echo "VPN off; direct internet restored"
}

on() {
    killall sing-box 2>/dev/null || true
    echo 1 > /proc/sys/net/ipv4/ip_forward
    echo 1 > /proc/sys/net/ipv6/conf/all/disable_ipv6 2>/dev/null || true

    iptables -t mangle -C FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu 2>/dev/null || \
        iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu

    "$SB" run -C "$CONF" > /tmp/sb.log 2>&1 &
    SB_PID=$!
    sleep 2
    if ! kill -0 "$SB_PID" 2>/dev/null; then
        echo "FAIL: sing-box died on start; see /tmp/sb.log"
        off
        exit 1
    fi

    iptables -t nat -N SINGBOX 2>/dev/null || true
    iptables -t nat -F SINGBOX
    iptables -t nat -A SINGBOX -d "$LAN" -j RETURN
    iptables -t nat -A SINGBOX -p tcp -j REDIRECT --to-ports "$REDIRECT_PORT"
    if ! iptables -t nat -C PREROUTING -p tcp -j SINGBOX 2>/dev/null; then
        iptables -t nat -A PREROUTING -p tcp -j SINGBOX
    fi
    if ! iptables -C FORWARD -p udp --dport 443 -j REJECT 2>/dev/null; then
        iptables -A FORWARD -p udp --dport 443 -j REJECT
    fi

    echo "Checking connectivity (up to 90 s)..."
    i=0
    while [ "$i" -lt 18 ]; do
        if ping -c 1 -W 2 8.8.8.8 >/dev/null 2>&1; then
            echo "SUCCESS: VPN is working"
            exit 0
        fi
        sleep 5
        i=$((i+1))
    done

    echo "FAIL: no connectivity; rolling back"
    off
    exit 1
}

case "$1" in
    on) on ;;
    off) off ;;
    *) echo "usage: $0 on|off"; exit 2 ;;
esac
