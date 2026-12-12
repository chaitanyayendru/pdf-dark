# Security policy

PDF Dark opens untrusted documents, so security reports are very welcome.

## Reporting

Please **don't open a public issue.** Use GitHub's private reporting:
**Security → Report a vulnerability** on this repository, or go to
https://github.com/chaitanyayendru/pdf-dark/security/advisories/new.

Expect an acknowledgement within a few days. Fixes ship as a new store release.

## Scope

In scope: the extension code in this repository (`background.js`, `shared/`,
`viewer/`) and its manifest and CSP.

Bugs in PDF.js itself belong upstream at https://github.com/mozilla/pdf.js. Do
let us know as well, so we can update the vendored copy.

## Design guarantees we treat as security bugs if broken

- No standing host permissions and no content scripts
- No remote code: CSP `script-src 'self' 'wasm-unsafe-eval'`
- PDF-embedded JavaScript is never executed
- No network requests except fetching the PDF the user opened
- `lib/` matches the pinned `pdfjs-dist` release on npm (verified in CI)
