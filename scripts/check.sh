#!/usr/bin/env bash
# Repository checks used by CI (and handy locally): syntax, manifest policy,
# vendored PDF.js integrity. Exits non-zero on any problem.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
fail() { echo "::error::$*"; exit 1; }

echo "• JavaScript syntax"
node --check background.js
for f in shared/*.js viewer/*.js; do node --input-type=module --check < "$f" || fail "syntax error in $f"; done

echo "• Manifest security policy"
python3 - <<'PY'
import json, sys
m = json.load(open("manifest.json"))
errors = []
allowed_perms = {"activeTab", "contextMenus", "scripting", "storage"}
extra = set(m.get("permissions", [])) - allowed_perms
if extra: errors.append(f"new permissions need review: {sorted(extra)}")
if m.get("host_permissions"): errors.append("host_permissions must stay empty (use optional_host_permissions)")
if m.get("content_scripts"): errors.append("static content_scripts are not allowed; site dark mode is registered per opted-in origin at runtime")
if m.get("web_accessible_resources"): errors.append("web_accessible_resources would expose the viewer to web pages")
csp = m.get("content_security_policy", {}).get("extension_pages", "")
for needle in ["default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "object-src 'none'"]:
    if needle not in csp: errors.append(f"CSP lost: {needle}")
for bad in ["unsafe-eval'", "unsafe-inline", "http://*", "https://*"]:
    if bad in csp.replace("wasm-unsafe-eval'", ""): errors.append(f"CSP must not contain {bad}")
if m.get("manifest_version") != 3: errors.append("manifest_version must be 3")
if errors:
    for e in errors: print("::error::" + e)
    sys.exit(1)
print("  ok:", m["name"], m["version"])
PY

echo "• No remote code or dynamic evaluation"
if grep -rnE "\beval\(|new Function\(|importScripts\(\s*['\"]https?:|<script[^>]+src=['\"]https?:" background.js shared viewer content; then
  fail "found eval/remote script usage"
fi

echo "• Vendored PDF.js hashes"
( cd lib && sha256sum -c SHA256SUMS --quiet ) || fail "lib/ does not match lib/SHA256SUMS"
( cd lib/docs && sha256sum -c SHA256SUMS --quiet ) || fail "lib/docs/ does not match lib/docs/SHA256SUMS"

if [[ "${VERIFY_UPSTREAM:-0}" == "1" ]]; then
  echo "• Vendored PDF.js matches npm registry"
  VERSION="$(sed 's/pdfjs-dist@//' lib/VERSION)"
  TMP="$(mktemp -d)"
  ( cd "$TMP" && npm pack "pdfjs-dist@$VERSION" --silent >/dev/null && tar xzf "pdfjs-dist-$VERSION.tgz" )
  P="$TMP/package"
  cmp lib/pdf.min.mjs "$P/build/pdf.min.mjs" && cmp lib/pdf.worker.min.mjs "$P/build/pdf.worker.min.mjs" \
    && cmp lib/pdf_viewer.mjs "$P/web/pdf_viewer.mjs" && cmp lib/pdf_viewer.css "$P/web/pdf_viewer.css" \
    || fail "lib/ differs from pdfjs-dist@$VERSION on npm"
  for d in cmaps standard_fonts wasm iccs images; do diff -rq "lib/$d" "$P/${d/images/web\/images}" >/dev/null || fail "lib/$d differs from npm"; done
  rm -rf "$TMP"

  echo "• Document libraries match npm registry"
  TMP="$(mktemp -d)"
  while IFS=@ read -r name ver; do
    ( cd "$TMP" && npm pack "$name@$ver" --silent >/dev/null && mkdir "$name" && tar xzf "$name-$ver.tgz" -C "$name" )
  done < lib/docs/VERSIONS
  cmp lib/docs/mammoth.browser.min.js "$TMP/mammoth/package/mammoth.browser.min.js" \
    && cmp lib/docs/marked.esm.js "$TMP/marked/package/lib/marked.esm.js" \
    && cmp lib/docs/purify.es.mjs "$TMP/dompurify/package/dist/purify.es.mjs" \
    || fail "lib/docs/ differs from npm"
  rm -rf "$TMP"
fi
echo "All checks passed."
