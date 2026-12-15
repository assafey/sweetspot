#!/usr/bin/env sh
# Builds dist/sweetspot-v<version>.zip for "Install skin → ZIP file" in Decaid.
# manifest.json and index.html sit at the root of the zip, as Decaid expects.
set -e
cd "$(dirname "$0")/.."
VERSION=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' manifest.json)
mkdir -p dist
OUT="dist/sweetspot-v${VERSION}.zip"
rm -f "$OUT"
zip -qr "$OUT" manifest.json index.html css js
echo "$OUT"
