#!/bin/sh
set -eu

CUSTOM_DIR="${CUSTOM_DIR:-/usr/share/nginx/html/assets/custom}"
SKINS_FILE="${SKINS_FILE:-/usr/share/nginx/html/assets/skins.json}"

if [ -x /generate_skins_json.sh ]; then
  /generate_skins_json.sh "$CUSTOM_DIR" "$SKINS_FILE"
else
  echo "warning: generate_skins_json.sh missing — skins.json not refreshed" >&2
fi
