#!/usr/bin/env bash
# Builds the store upload: dist/pdf-dark-<version>.zip
# Only runtime files go in the zip (no scripts, store assets or docs).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

VERSION="$(python3 -c 'import json;print(json.load(open("manifest.json"))["version"])')"
OUT="dist/pdf-dark-$VERSION.zip"

# Sanity checks before packaging
python3 -c 'import json;json.load(open("manifest.json"))'
for f in background.js shared/*.js viewer/*.js; do
  node --check "$f" 2>/dev/null || node --input-type=module --check < "$f"
done
( cd lib && sha256sum -c SHA256SUMS --quiet ) && ( cd lib/docs && sha256sum -c SHA256SUMS --quiet ) || { echo "lib/ hashes don't match SHA256SUMS"; exit 1; }
test -f icons/icon128.png || { echo "Run scripts/make-icons.py first"; exit 1; }

mkdir -p dist
rm -f "$OUT"
python3 - "$OUT" <<'EOF'
import sys, zipfile, pathlib
out = sys.argv[1]
include = ['manifest.json', 'background.js', 'shared', 'viewer', 'content', 'lib', 'icons']
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for item in include:
        p = pathlib.Path(item)
        files = [p] if p.is_file() else sorted(x for x in p.rglob('*') if x.is_file())
        for f in files:
            if f.suffix == '.map':
                continue
            z.write(f, f.as_posix())
print(out, f'{pathlib.Path(out).stat().st_size/1e6:.1f} MB')
EOF
