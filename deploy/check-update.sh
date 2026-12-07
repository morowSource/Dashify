#!/bin/sh
# Check the latest GitHub release for the current model token.
# This is a check-only helper; apply logic must verify checksum and roll back.
set -eu
REPO="${DASHIFY_REPO:-morowSource/Dashify}"
MODEL="${MODEL_TAG:-GINGLE804GW}"
API="https://api.github.com/repos/$REPO/releases/latest"
JSON="$(curl -fsSL --max-time 20 "$API")" || { echo "update check failed"; exit 1; }
TAG="$(printf '%s' "$JSON" | sed -n 's/.*"tag_name":[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)"
case "$TAG" in
  "$MODEL"-v*|v*) echo "update available: $TAG" ;;
  "") echo "no tag_name in response"; exit 1 ;;
  *) echo "ignored release for another model: $TAG"; exit 0 ;;
esac
