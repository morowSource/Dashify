# Technical Task: Port Dashify to Another Router

This document is written for an AI coding agent. Follow it literally; do not
invent vendor APIs. The goal is a read-only port first, then verified writes.

## 1. Scope

Dashify is a local panel that runs on the router. It must not replace the
vendor firmware. The stock OS, GPON/ONT stack, Wi-Fi driver and switch driver
remain in place. The panel only calls vendor management interfaces and manages
sing-box as a separate user-space service.

## 2. Repository layout

```
backend/        Rust Axum API, SQLite, sing-box, MIB adapter
frontend/       React 19 + Vite + Tailwind 4 + Motion + anime.js
deploy/         build-mips.sh, start.sh, install-remote.sh, cc-mips.sh
TechnicalTaskToAIPort.md
```

The `main` branch is the generic panel. The model branch (for example `gingle`)
contains the ready pin for a specific device.

## 3. Adapter contract

Current reference adapter: `backend/src/mib.rs` for Realtek `configd`.

Required functions:

- `get_many(names) -> Vec<(name, value)>` — read settings without changing state.
- `set_many(pairs) -> Result<()>` — write settings and commit them. Must be
  called only when `allow_writes` is enabled and after a backup.
- model detection — a stable model token such as `GINGLE804GW`.
- service control — start/stop/reload sing-box through the vendor script.

For OpenWrt, implement a parallel adapter over UCI/ubus. Do not mix vendor
commands into the UI layer.

## 4. Discovery procedure for a new model

1. Get root SSH access on the target.
2. Identify the vendor management tool:
   - Realtek stock: `configd`, `mib`, `mib getname 0`, `mib get NAME`.
   - OpenWrt: `uci show`, `ubus call ...`.
3. Dump only **names**, never values: `mib getname 0` contains 1000+ entries.
4. Map the user-facing settings:
   - Wi-Fi: `SSID`, `WLAN1_SSID`, `WLAN_WPA_PSK`, `WLAN1_WPA_PSK`,
     `WLAN_CHANNEL`, `WLAN1_CHANNEL`, `WLAN_CHANNELWIDTH`,
     `WLAN1_CHANNELWIDTH`, `WLAN_BAND`, `WLAN1_BAND`, `HIDDEN_SSID`,
     `WLAN1_HIDDEN_SSID`, `WLAN_DISABLED`, `WLAN1_DISABLED`,
     `WLAN_WPA_AUTH`, `WLAN1_WPA_AUTH`.
   - LAN/DHCP: `LAN_IP_ADDR`, `LAN_SUBNET`, `LAN_DHCP_START`,
     `LAN_DHCP_END`, `LAN_DHCP_LEASE`, `LAN_DHCP_DOMAIN`, `LAN_DHCP_GATEWAY`,
     `DHCP_MODE`, `DHCPS_DNS1`, `DHCPS_DNS2`, `DNS1`, `DNS2`.
   - WAN: `WAN_MODE`, `WAN_PHY_PORT`, `TOTAL_DOWNSTREAM_BANDWIDTH`.
   - Firewall: `PORT_FW_ENABLE`, `DMZ_ENABLE`, `DMZ_IP`, `DMZ_WAN`, `UPNP`,
     `ACL_CAPABILITY`; chain tables must be inspected before writing.
   - System: `USER_NAME`, `NTP_ENABLED`, `NTP_SERVER_HOST1`, `SYSLOG_MODE`,
     `SYSLOG_LOG_LEVEL`.
5. Verify every read with `mib get NAME` before wiring it into `GET /api/panel`.
6. Do not run `mib set`/`mib commit` during discovery.

## 5. Write safety

- `settings.allow_writes` is `false` by default.
- Before any write: snapshot the vendor config (`config.xml`, MIB dump) and
  store it with a timestamp; keep at least 36 hours.
- Require an explicit user confirmation and show the exact MIB keys changed.
- After a write, reconnect checks are the responsibility of the model adapter.
  If the panel loses connectivity, the vendor watchdog must recover.
- Never write GPON/OMCI, calibration or EEPROM names.
- Never expose the internet-facing panel without TLS and the two-stage warning.

## 6. Build and deploy

Target: `mips-unknown-linux-musl`, big-endian, soft-float.

```sh
./deploy/build-mips.sh
```

- Use `-Z build-std=std,panic_abort`.
- Use Zig for C dependencies (`deploy/cc-mips.sh`).
- Link with `-C link-arg=-no-pie`. Static PIE is broken on the 4.4 kernel.
- Keep `backend/src/timefix.rs`; musl time64 otherwise panics with EOVERFLOW.
- Package `dashify`, `static/`, `start.sh`, `install-remote.sh`.

On the router:

- binary/static: `/var/apps/dashify`
- data: `/var/mnt/usb1_1/dashify` (or a model-specific path)
- sing-box: `/var/apps/sing-box`
- start via `start.sh` (busybox has no `nohup`; the script uses `trap '' HUP`).

## 7. UI requirements

- RU/EN with browser auto-detection and a switch.
- Simple and Advanced modes. Simple: Wi-Fi, WAN, VPN, status.
- Advanced: Wi-Fi/LAN/WAN/Firewall/System/Servers/Subscriptions/AdGuard/Settings.
- All edits in modals; no inline long forms.
- Mobile: one column, full-width charts, horizontally scrollable tabs.
- Cloudflare-like static dot grid; no purple gradients/glow/emoji labels.
- Global search/command palette is required for Advanced.

## 8. Release and auto-update

- Release tag format: `<MODEL_TOKEN>-v<semver>`, for example
  `GINGLE804GW-v0.4.0`.
- The updater must:
  1. read the latest GitHub release for `morowSource/Dashify`;
  2. accept it only if `tag_name` starts with the current model token;
  3. verify asset size/checksum;
  4. back up the current binary/static;
  5. atomically replace and restart the panel;
  6. roll back on health-check failure.
- Never auto-update across model tokens.

## 9. Test checklist

- `cargo test` (parser, rules, time).
- `tsc -b` + `vite build`.
- Read-only live probe of every vendor key.
- Mock adapter for write tests.
- Live write test only on a dedicated router with a backup and a recovery path.
- Check that sing-box/PID/config are untouched by panel startup.

## 10. Definition of done

- Read-only pages work on the target model without changing state.
- Writes are gated, backed up, confirmed and revertible.
- RU/EN, Simple/Advanced and mobile layout are complete.
- Porting docs, model branch and release tag exist.
- No secrets are committed to the public repository.
