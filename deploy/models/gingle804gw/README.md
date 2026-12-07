# Gingle 804GW-DG model pin

Model token: `GINGLE804GW`

Hardware: Realtek RTL9607C, 2 cores / 4 VPEs, 416 MiB RAM, 256 MiB SPI-NAND,
stock Linux 4.4.140, glibc 2.23, big-endian MIPS.

Vendor paths:

- management: `configd` + `/bin/mib`
- sing-box: `/var/apps/sing-box/sing-box`, config `/var/apps/sing-box/conf`
- VPN script: `/var/apps/sing-box/vpn.sh`
- panel: `/var/apps/dashify`
- data: `/var/mnt/usb1_1/dashify`

Build target: `mips-unknown-linux-musl`, soft-float, non-PIE, time64 shim.

Release tags must start with `GINGLE804GW-`, for example
`GINGLE804GW-v0.4.0`.

Read-only MIB keys verified live: Wi-Fi/LAN/WAN/Firewall/System names listed
in `TechnicalTaskToAIPort.md`. Writes are disabled by default via
`settings.allow_writes`.
