# Dashify

A local-first router control panel for the Gingle 804GW-DG / Realtek RTL9607C
stock firmware, with a porting path for other routers.

The panel runs on the router itself. It is a single Rust binary (big-endian
MIPS, static) plus a React PWA frontend. It does not replace the stock
firmware: GPON, Wi-Fi, the switch and the vendor OMCI stack stay intact.

## What works

- Web UI on `http://<router>:8080/`, plus optional HTTPS on `:8443` for
  internet exposure (self-signed certificate, fingerprint shown in the UI).
- RU/EN UI with browser auto-detection and a manual switch. The login, setup,
  forgot-password and SPA screens all follow `Accept-Language` / the language
  cookie.
- GitHub Releases updater: version check, SHA-256 verification, staged
  replace, restart, one-click rollback, optional auto-apply every 6 hours.
- Simple and Advanced modes; the mode filters navigation and visible settings.
- Dashboard: status, memory, uptime, live traffic, latency and history.
- VPN page: sing-box connect/disconnect/restart, server selection, per-server
  settings, URI import, subscriptions, routing rules, live chart, logs, and
  config validation before restart.
- Network page (Advanced): read-only Wi-Fi/LAN/WAN/Firewall/System data from
  the stock `configd`/`mib` API. Wi-Fi, LAN, WAN DNS, DMZ and UPnP writes exist
  but are disabled by default behind `allow_writes` until verified on a live unit.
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

Release tags use `vX.Y.Z` (for example `v0.2.0`). Pushing a tag starts
`.github/workflows/release.yml`, which builds the MIPS binary and publishes
`dashify-mips.tar.gz` plus its SHA-256 file. The panel accepts only archives
whose GitHub digest (or `.sha256` asset) matches and whose ELF header is
big-endian MIPS32.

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
with mode `0600` when no users exist. `install-remote.sh` stops the old process
before starting the new binary.

### HTTPS

The HTTPS listener binds `DASHIFY_HTTPS_BIND` (default `0.0.0.0:8443`) and is
gated by the `tls_exposure` setting. Certificates are generated on first start
with SANs `dashify.local`, `localhost`, `192.168.0.1`; add more with
`DASHIFY_TLS_NAMES=host,ip`. The certificate is self-signed, so browsers warn
once. The private key is stored in the UBIFS install directory, not on USB.

### Updates

The panel checks `https://api.github.com/repos/<repo>/releases/latest`
(`DASHIFY_UPDATE_REPO`, default `morowSource/Dashify`). Press **Check** in
Settings → System to see the current/latest version, or enable auto-update to
apply a verified release after the six-hour check. Applying replaces
`dashify`, `static/` and `start.sh`, keeps `.prev` copies, and restarts through
`start.sh`. Rollback is available from the same card.

## Status and limits

- Network writes are implemented but intentionally disabled until verified on
  the target model. Read paths are tested live.
- GPON optical telemetry (RX/TX power, temperature, OLT state) is not exposed
  by the stock firmware; the UI shows only the available model/mode/speed/SN
  fields and states the limitation.
- Port forwarding is still read-only; the full editor needs verified
  `PORT_FW_TBL`/ACL MIB tables. WAN DNS, DMZ and UPnP writes are implemented.
- The panel is LAN-only by default. HTTPS on `:8443` is opt-in and protected by
  a two-stage warning (20 s + 5 s). A self-signed certificate is generated at
  `/var/apps/dashify/tls/`; compare its fingerprint in the browser. Enabling
  HTTPS does not open a firewall port: create a TCP forward to `8443` manually
  and do not rely on it behind CGNAT.
- Auto-update is opt-in. Release assets are verified against the GitHub API
  digest or the published `.sha256`; rollback keeps `dashify.prev` and
  `static.prev` in the install directory.

## License

MIT unless stated otherwise in a file header.
