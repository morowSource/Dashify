#!/bin/sh
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/out/dashify"
ZIG_TARGET="mips-linux-musleabi"

echo "== frontend =="
cd "$ROOT/frontend"
node ./node_modules/typescript/bin/tsc -b
node ./node_modules/vite/bin/vite.js build

echo "== backend (mips) =="
cat > "$ROOT/backend/linker-mips.sh" <<'LINK'
#!/bin/sh
exec zig cc -target mips-linux-musleabi "$@"
LINK
chmod +x "$ROOT/backend/linker-mips.sh"
mkdir -p "$ROOT/backend/.cargo"
cat > "$ROOT/backend/.cargo/config.toml" <<CONF
[target.mips-unknown-linux-musl]
linker = "$ROOT/backend/linker-mips.sh"
CONF

cd "$ROOT/backend"
RUSTC_BOOTSTRAP=1 \
CC_mips_unknown_linux_musl="$ROOT/deploy/cc-mips.sh" \
AR_mips_unknown_linux_musl="zig ar" \
CFLAGS_mips_unknown_linux_musl="-O2" \
cargo rustc --release --bin dashify -Z build-std=std,panic_abort --target mips-unknown-linux-musl -- -C link-arg=-no-pie

mkdir -p "$OUT"
cp "$ROOT/backend/target/mips-unknown-linux-musl/release/dashify" "$OUT/dashify"
rm -rf "$OUT/static"
cp -r "$ROOT/frontend/dist" "$OUT/static"
cp "$ROOT/deploy/start.sh" "$OUT/start.sh"
cp "$ROOT/deploy/install-remote.sh" "$OUT/install-remote.sh"
cp "$ROOT/deploy/repair.sh" "$OUT/repair.sh"
cp "$ROOT/deploy/vpn.sh" "$OUT/vpn.sh"
chmod +x "$OUT/dashify" "$OUT/start.sh" "$OUT/install-remote.sh" "$OUT/repair.sh" "$OUT/vpn.sh"
tar -czf "$ROOT/out/dashify.tar.gz" -C "$OUT" .
echo "== built =="
ls -lh "$OUT"
