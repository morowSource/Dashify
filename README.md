# Dashify

A local-first router control panel for the Gingle 804GW-DG / Realtek RTL9607C
stock firmware, with a porting path for other routers.

The panel runs on the router itself. It is a single Rust binary (big-endian
MIPS, static) plus a React PWA frontend. It does not replace the stock
firmware: GPON, Wi-Fi, the switch and the vendor OMCI stack stay intact.

## What works

- Web UI on `http://<router>:8080/` (LAN HTTP; TLS required for WAN exposure).
- RU/EN UI with browser auto-detection and a manual switch.
- Simple and Advanced modes; the mode filters navigation and visible settings.
- Dashboard: status, memory, uptime, live traffic, latency and history.
- VPN page: sing-box connect/disconnect/restart, server selection, per-server
  settings, URI import, subscriptions, routing rules, live chart, logs, and
  config validation before restart.
- Network page (Advanced): read-only Wi-Fi/LAN/WAN/Firewall/System data from
  the stock `configd`/`mib` API. Wi-Fi and LAN writes exist but are disabled
  by default behind `allow_writes` until verified on a live unit.
- AdGuard Home control via its HTTP API (optional).
- Traffic accounting and history (SQLite on USB).
- Static dot-grid background, dark minimal design, mobile single-column layout.

## Architecture

```
React 19 + Vite + Tailwind 4 + Motion + anime.js
        │  HTTP/JSON
Rust Axum API ── SQLite (USB) ── configd/mib (stock settings)
        │                       └─ sing-box Clash API / vpn.sh
        └─ static assets in /var/apps/dashify/static
```

The stock router is controlled through `configd`/`mib`, the vendor
configuration service. `mib getname 0` lists the available settings; `mib get`
reads them and `mib set` + `mib commit cs` writes them. Writes are gated by the
`allow_writes` setting and must be verified model by model.

## Branches

- `main` — the panel itself, generic structure and documentation.
- `gingle` — the ready-to-deploy Gingle 804GW-DG model pin.

Release tags must include the model as a single token, for example
`GINGLE804GW-v0.4.0`. Auto-update must only accept releases whose tag starts
with the current model token.

## Build

Requirements: Node 20+, Rust 1.9x, Zig, `rust-src`.

```sh
cd frontend && npm install
./deploy/build-mips.sh
```

The target is `mips-unknown-linux-musl` (big-endian, soft-float). The build
uses `-Z build-std` and Zig as the C compiler/linker. The final link must be
non-PIE: static PIE self-relocation on this 4.4 kernel jumps into the ELF header
(SIGILL). `backend/src/timefix.rs` provides the legacy 32-bit `clock_gettime`
shim required by musl time64.

Tests:

```sh
./deploy/test.sh
```

## Deploy

```sh
scp -P 2222 -r out/dashify root@192.168.0.1:/var/apps/
ssh -p 2222 root@192.168.0.1 'sh /var/apps/dashify/install-remote.sh'
```

Default paths:

- binary/static: `/var/apps/dashify`
- SQLite and runtime data: `/var/mnt/usb1_1/dashify/dashify.db`
- sing-box config: `/var/apps/sing-box/conf`
- VPN script: `/var/apps/sing-box/vpn.sh`

The first admin password is written to `/var/apps/dashify/initial-password.txt`
with mode `0600` when no users exist.

## Status and limits

- Network writes are implemented but intentionally disabled until verified on
  the target model. Read paths are tested live.
- GPON optical telemetry (RX/TX power, temperature, OLT state) is the next
  provider to add.
- First-run setup wizard, global command palette and release auto-update are
  planned. The repository currently contains the adapter and UI groundwork.
- The panel is LAN-only by default. Exposing it to the internet requires TLS,
  a two-stage warning and a 20 s + 5 s confirmation flow (not implemented yet).

## License

MIT unless stated otherwise in a file header.
