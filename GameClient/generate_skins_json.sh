#!/bin/sh
set -eu

if [ -z "${1:-}" ]; then
  echo "Usage: $0 <customs_directory> [output_file]" >&2
  exit 1
fi

INPUT_DIR=$1
OUTPUT_FILE=${2:-./public/assets/skins.json}

mkdir -p "$(dirname "$OUTPUT_FILE")"

{
  printf '['
  first=1
  for dir in "$INPUT_DIR"/*; do
    [ -d "$dir" ] || continue
    name=$(basename "$dir")
    # skip hidden dirs
    case "$name" in
      .*) continue ;;
    esac
    if [ "$first" -eq 1 ]; then
      first=0
    else
      printf ','
    fi
    printf '"%s"' "$name"
  done
  printf ']\n'
} > "$OUTPUT_FILE"

echo "Wrote $OUTPUT_FILE"
