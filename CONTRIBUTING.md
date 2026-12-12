# Contributing

Thanks for helping! The project has no build step: it's plain ES modules plus a
vendored copy of PDF.js.

## Develop
1. Clone the repo, then open `edge://extensions`, turn on Developer mode, choose
   **Load unpacked** and select the repo folder.
2. Edit the files, then click **Reload** on the extension card.
3. Run the checks: `bash scripts/check.sh` (add `VERIFY_UPSTREAM=1` to compare
   `lib/` with npm).

## Ground rules
- **Keep the security model.** No new permissions, content scripts, remote code,
  analytics or third-party network calls. CI enforces most of this in
  `scripts/check.sh`.
- Don't hand-edit `lib/`. Use `scripts/vendor-pdfjs.sh <version>`.
- Keep features local-first. Anything stored goes in `chrome.storage.local`,
  keyed by the PDF's content fingerprint, never by URL.
- Update `CHANGELOG.md` for user-visible changes.

## Releasing (maintainers)
1. Bump `version` in `manifest.json` and add a `CHANGELOG.md` entry.
2. Commit, then `git tag vX.Y.Z && git push --tags`.
3. The Release workflow attaches the store zip to a GitHub release. Upload that
   zip to Partner Center.
