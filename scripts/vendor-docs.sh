#!/usr/bin/env bash
# Vendors the document-viewer libraries into lib/docs/ from the npm registry
# (npm verifies each tarball's sha512 integrity). Pinned versions below.
#   mammoth  — DOCX → HTML          (BSD-2-Clause)
#   marked   — Markdown → HTML      (MIT)
#   dompurify — HTML sanitizer      (MPL-2.0 OR Apache-2.0)
set -euo pipefail
MAMMOTH=1.13.1
MARKED=18.4.2
DOMPURIFY=3.5.1
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
cd "$TMP"
for spec in "mammoth@$MAMMOTH" "marked@$MARKED" "dompurify@$DOMPURIFY"; do
  echo "$spec  $(npm view "$spec" dist.integrity)"
  npm pack "$spec" --silent >/dev/null
done
mkdir m k d
tar xzf "mammoth-$MAMMOTH.tgz" -C m; tar xzf "marked-$MARKED.tgz" -C k; tar xzf "dompurify-$DOMPURIFY.tgz" -C d

OUT="$ROOT/lib/docs"
rm -rf "$OUT"; mkdir -p "$OUT"
cp m/package/mammoth.browser.min.js "$OUT/"
cp k/package/lib/marked.esm.js "$OUT/"
cp d/package/dist/purify.es.mjs "$OUT/"
cp m/package/LICENSE "$OUT/LICENSE-mammoth"
cp k/package/LICENSE "$OUT/LICENSE-marked"
cp d/package/LICENSE "$OUT/LICENSE-dompurify"; cp d/package/LICENSE-MPL "$OUT/LICENSE-dompurify-MPL"
printf 'mammoth@%s\nmarked@%s\ndompurify@%s\n' "$MAMMOTH" "$MARKED" "$DOMPURIFY" > "$OUT/VERSIONS"
( cd "$OUT" && sha256sum mammoth.browser.min.js marked.esm.js purify.es.mjs > SHA256SUMS )
echo "Vendored into lib/docs/"
