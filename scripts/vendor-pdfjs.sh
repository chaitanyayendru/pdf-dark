#!/usr/bin/env bash
# Re-vendors PDF.js into lib/ from the npm registry.
# npm verifies the tarball against the registry's sha512 integrity hash;
# this script also prints the hash so you can record or compare it.
# Usage: scripts/vendor-pdfjs.sh [version]    (default: pinned version below)
set -euo pipefail

VERSION="${1:-6.5.438}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cd "$TMP"
echo "Registry integrity for pdfjs-dist@$VERSION:"
npm view "pdfjs-dist@$VERSION" dist.integrity
npm pack "pdfjs-dist@$VERSION" --silent >/dev/null
tar xzf "pdfjs-dist-$VERSION.tgz"
P="$TMP/package"

rm -rf "$ROOT/lib"
mkdir -p "$ROOT/lib"
cp "$P/build/pdf.min.mjs" "$P/build/pdf.worker.min.mjs" "$ROOT/lib/"
cp "$P/web/pdf_viewer.mjs" "$P/web/pdf_viewer.css" "$ROOT/lib/"
cp -r "$P/web/images" "$P/cmaps" "$P/standard_fonts" "$P/wasm" "$P/iccs" "$ROOT/lib/"
cp "$P/LICENSE" "$ROOT/lib/LICENSE-pdfjs"

( cd "$ROOT/lib" && sha256sum pdf.min.mjs pdf.worker.min.mjs pdf_viewer.mjs > SHA256SUMS )
echo "pdfjs-dist@$VERSION" > "$ROOT/lib/VERSION"
echo "Vendored pdfjs-dist@$VERSION into lib/"
