# PDF Dark 🌙

[![CI](https://github.com/chaitanyayendru/pdf-dark/actions/workflows/ci.yml/badge.svg)](https://github.com/chaitanyayendru/pdf-dark/actions/workflows/ci.yml)
[![CodeQL](https://github.com/chaitanyayendru/pdf-dark/actions/workflows/codeql.yml/badge.svg)](https://github.com/chaitanyayendru/pdf-dark/actions/workflows/codeql.yml)
[![Release](https://img.shields.io/github/v/release/chaitanyayendru/pdf-dark)](https://github.com/chaitanyayendru/pdf-dark/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A Microsoft Edge (and Chrome) extension for reading PDFs in dark mode. It renders
with a bundled, pinned copy of Mozilla's PDF.js, entirely inside the browser.

![Highlights and notes in PDF Dark](store/screenshots/02.png)

**[Download the latest release](https://github.com/chaitanyayendru/pdf-dark/releases/latest)** ·
[Privacy policy](https://chaitanyayendru.github.io/pdf-dark/privacy) ·
[Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

## Install

**From a release:** download `pdf-dark-<version>.zip` from
[Releases](https://github.com/chaitanyayendru/pdf-dark/releases/latest) and unzip it.
Then open `edge://extensions`, turn on **Developer mode**, click **Load unpacked**
and choose the unzipped folder.

**From source:**
1. Run `git clone https://github.com/chaitanyayendru/pdf-dark`.
2. Open `edge://extensions`, turn on **Developer mode**, click **Load unpacked**
   and choose the cloned folder.
3. Optional: on the Details page, turn on **Allow access to file URLs** so that
   local PDFs open directly from the address bar. Without it, local files still
   work through **Open** or drag and drop.

## Features

### New in 2.0

| Feature | How |
|---|---|
| **Command palette** | **Ctrl+K**. Fuzzy-search every command, heading, highlight and theme. Type `42` to jump to page 42, or `150%` to zoom |
| **Highlights and notes** | Select text, then pick a color from the pop-up bar or press **H**. Click a highlight to recolor it, add a note, copy it or delete it (with undo). Highlights stay put at any zoom or rotation |
| **Notes panel and Markdown export** | **N**. Filterable list of every highlight and note. Click one to jump there. **Export .md** downloads them grouped by page |
| **Read aloud** | **R** (or 🔊 on a selection to start there). Outlines the sentence being read and scrolls to follow it, with speed, voice and skip controls |
| **Themes** | In the ☀ panel or the palette: Classic, OLED black, Midnight blue, Solarized, Sepia night, Dracula, Matrix, Amber terminal. They work in both Invert and Smart styles |
| **Reading ruler** | **L**. Dims everything except a band that follows your cursor. **Alt+wheel** resizes it |
| **Auto-scroll teleprompter** | **A** to start or stop, **[** and **]** to change speed. Hold the mouse button to pause |
| **Auto warmth after sunset** | ☀ panel. Warmth ramps up 6–9 pm, stays on overnight and fades out at 6 am |
| **Time left** | After a few pages, the toolbar shows "~12 min left" at your reading pace |

### Everything else

| Feature | How |
|---|---|
| Open the current PDF dark | Toolbar icon or **Alt+Shift+D**. On a non-PDF page, this opens an empty viewer |
| Open a linked PDF | Right-click the link and choose **Open PDF in dark mode** |
| Local files | **Open**, Ctrl+O or drag and drop |
| Dark styles | **D** cycles Invert → Smart → Off. Your choice is remembered |
| Brightness / contrast / warmth | **T** or ☀. Works in every style. Warmth adds a sepia tint for night reading |
| Contents and thumbnails sidebar | **S** or ☰. Uses the PDF's bookmarks, with lazily rendered page thumbnails |
| Resume reading | Reopens each PDF at your last page and zoom. Can be turned off or cleared under **?** |
| Two-page view | **W** |
| Rotate | **Shift+R** |
| Presentation mode | **F**. Full screen, one page at a time, flip with arrows or space |
| Find | Ctrl+F. Enter goes to the next match, Shift+Enter to the previous one |
| Page navigation | **J/K** (or N/P), Home/End, page box |
| Zoom | Ctrl+= / Ctrl+- / Ctrl+wheel. Ctrl+0 fits the page width |
| Save a copy | Ctrl+S |
| All shortcuts | **?** |

**Dark styles**
- **Invert** (default): inverts colors and rotates hues back, so red stays reddish.
  Works on everything, including scanned pages. Photos look like negatives.
- **Smart**: PDF.js redraws text and vector art in light-on-dark and leaves
  embedded photos alone. Colored vector content (charts, colored text) becomes grey.
- **Off**: original colors. The tuning sliders still apply, so it doubles as a
  dimmed or warm "paper" mode.

## Security model

- **Permissions:** only `activeTab`, `contextMenus` and `storage`. There are no
  content scripts and no standing access to any site.
- **Per-site opt-in only.** The viewer asks for access to one origin, and only when
  a download fails. You can revoke it on the extension's Details page.
- **No remote code.** PDF.js 6.5.438 is vendored from npm (integrity-checked).
  `lib/SHA256SUMS` pins the vendored files, and `scripts/package.sh` refuses to
  build if they don't match. The CSP is `script-src 'self' 'wasm-unsafe-eval'` with
  `default-src 'none'`.
- **PDF JavaScript is never executed.** Forms aren't interactive and XFA is off.
  Outline and link URLs are restricted to http and https, and external links open
  with `noopener noreferrer`.
- **Local-only data.** Reading positions and highlights are keyed by a hash of the
  PDF's contents (no URLs or file names). Positions are capped at 200 documents.
- **Read aloud is on-device by default.** Only voices that run locally are offered.
  Edge's "Online (Natural)" voices send the text being read to Microsoft, so they
  sit behind a clearly labelled opt-in checkbox. The bytes handed from the background
  worker to the viewer are deleted when they're read, or within 10 minutes.
  The extension makes no network calls except fetching the PDF you asked for.

## Publish to Microsoft Edge Add-ons

The scripts below need bash, Node and Python. On Windows, use WSL or Git Bash.

1. **Create a developer account.** Sign in to Partner Center
   (partner.microsoft.com) with a Microsoft account
   and enroll in the Microsoft Edge program. Registration is free. Choose an
   **Individual** account unless you're publishing as a company; company accounts
   go through extra verification.
2. **Privacy policy URL:** `https://chaitanyayendru.github.io/pdf-dark/privacy`.
   GitHub Pages serves it from `docs/privacy.md`, so keep that file in sync with
   `store/PRIVACY.md`.
3. **Get the package.** Either download the zip from the matching GitHub release,
   which CI builds when you push a `vX.Y.Z` tag, or build it locally:
   ```bash
   bash scripts/check.sh              # same checks CI runs
   bash scripts/package.sh            # -> dist/pdf-dark-<version>.zip
   ```
4. **Submit.** In Partner Center, choose **Create new extension** and upload the zip.
   - *Availability:* Public, or Hidden if you only want to share the link.
   - *Properties:* category Productivity, privacy policy URL, and a website or
     support URL.
   - *Store listing:* paste from `store/listing.md`. Upload `store/logo-300.png`
     and `store/screenshots/*.png` (1280×800).
   - *Notes for certification:* paste the "Notes for certification" and
     permission-justification sections from `store/listing.md`.
5. **Publish** and wait for review. Microsoft reviews each submission before it
   goes live, which can take several business days.
6. **Updates:** bump `version` in `manifest.json`, add a `CHANGELOG.md` entry,
   then commit and push a tag (`git tag v2.1.0 && git push --tags`). Upload the
   release zip with **Update** in Partner Center.

**Also on Chrome:** the same zip works on the Chrome Web Store, which charges a
one-time developer fee. It asks for a 128×128 icon (`icons/icon128.png`) and the
same permission justifications.

## Updating PDF.js

```bash
bash scripts/vendor-pdfjs.sh 6.6.0   # or no argument for the pinned version
```

Check the PDF.js release notes first, because `viewer/*.js` depends on the
`pdf_viewer.mjs` API.

## Layout

```
manifest.json          MV3 manifest, permissions, CSP
background.js          toolbar/shortcut/context menu; fetch while activeTab is valid
shared/store.js        one-shot IndexedDB hand-off of PDF bytes
viewer/viewer.*        viewer page, controls, keyboard, loading
viewer/sidebar.js      outline + lazy thumbnails
viewer/prefs.js        settings, night tuning, reading positions
viewer/themes.js       color themes (Smart page colors + Invert tint/lift layers)
viewer/highlights.js   highlights & notes, Markdown export, page overlay layer
viewer/speech.js       read aloud with sentence tracking
viewer/palette.js      Ctrl+K command palette + fuzzy matching
viewer/extras.js       reading ruler, auto-scroll, circadian warmth, time-left
lib/                   vendored PDF.js (+ cmaps, fonts, wasm, LICENSE, SHA256SUMS)
icons/                 toolbar icons
store/                 listing copy, privacy policy, logo, screenshots
scripts/               check.sh (CI checks), package.sh, vendor-pdfjs.sh, make-icons.py
docs/                  GitHub Pages site (landing page + privacy policy)
.github/               CI, CodeQL, release workflow, issue/PR templates, Dependabot
```

## Known limits

- Edge's built-in viewer can't be restyled by extensions, so the PDF is reopened
  in this viewer. Back returns to Edge's viewer.
- There is no auto-open for every PDF, because that would need permanent access
  to all sites.
- There is no printing yet; use **Save** and print from Edge's viewer.
- Forms and annotations aren't supported, by design.
