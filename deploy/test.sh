#!/bin/sh
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/frontend"
node ./node_modules/typescript/bin/tsc -b
node ./node_modules/vite/bin/vite.js build
cd "$ROOT/backend"
cargo test
