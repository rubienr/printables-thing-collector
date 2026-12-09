#!/usr/bin/env bash
set -euo pipefail

PROJECT_NAME="printables-thing-collector"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
EXTENSION_DIR="$SCRIPT_DIR/extension"
OUTPUT_FOLDER="$SCRIPT_DIR"
OUTPUT_NAME="$PROJECT_NAME.xpi"

usage() {
  cat <<EOF
Usage: ${0##*/} [OPTIONS]

Package the contents of extension/ as a Firefox .xpi archive.

Options:
  -o, --output-folder PATH  Folder for the archive (relative to current directory)
  -n, --output-name NAME    Archive filename (.xpi is appended if omitted)
  -h, --help                Show this help and exit

Default output: $SCRIPT_DIR/$PROJECT_NAME.xpi
EOF
}

fail() {
  printf 'Error: %s\n' "$1" >&2
  exit "${2:-1}"
}

while (($#)); do
  case "$1" in
    -h|--help)
      usage
      exit 0
      ;;
    -o|--output-folder)
      (($# >= 2)) || fail "missing path after $1" 2
      OUTPUT_FOLDER="$2"
      shift 2
      ;;
    -n|--archive-name|--output-name)
      (($# >= 2)) || fail "missing name after $1" 2
      OUTPUT_NAME="$2"
      shift 2
      ;;
    *)
      fail "unknown option: $1 (use --help for usage)" 2
      ;;
  esac
done

[[ -f "$EXTENSION_DIR/manifest.json" ]] || fail "extension/manifest.json not found beside this script"
ARCHIVER=""
for candidate in zip bsdtar 7z; do
  if command -v "$candidate" >/dev/null 2>&1; then
    ARCHIVER="$candidate"
    break
  fi
done
[[ -n "$ARCHIVER" ]] || fail "install a ZIP-capable archiver ('zip', 'bsdtar', or '7z') to build the XPI"

case "$OUTPUT_NAME" in
  ""|.|..|*/*) fail "--output-name must be a filename, not a path" 2 ;;
  *.xpi|*.XPI) ;;
  *.*) fail "--output-name must use the .xpi extension" 2 ;;
  *) OUTPUT_NAME="$OUTPUT_NAME.xpi" ;;
esac

mkdir -p -- "$OUTPUT_FOLDER"
OUTPUT_FOLDER="$(cd -- "$OUTPUT_FOLDER" && pwd)"
ARCHIVE_PATH="$OUTPUT_FOLDER/$OUTPUT_NAME"

shopt -s dotglob nullglob
cd -- "$EXTENSION_DIR"
FILES=(*)
(( ${#FILES[@]} > 0 )) || fail "no extension files found"

rm -f -- "$ARCHIVE_PATH"
case "$ARCHIVER" in
  zip)
    zip -q -r -X "$ARCHIVE_PATH" "${FILES[@]}"
    ;;
  bsdtar)
    bsdtar --format zip -cf "$ARCHIVE_PATH" -C "$EXTENSION_DIR" "${FILES[@]}"
    ;;
  7z)
    7z a -tzip -bd -y "$ARCHIVE_PATH" "${FILES[@]}" >/dev/null
    ;;
esac
printf 'Created %s\n' "$ARCHIVE_PATH"
