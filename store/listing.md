# Store listing — copy/paste into Partner Center

## Name
PDF Dark — Dark Mode PDF Reader

## Category
Productivity

## Short description (summary)
Read any PDF in dark mode. Works offline and renders entirely in your browser, with no tracking and no access to your browsing.

## Description
Late-night reading shouldn't mean staring at a white page. PDF Dark opens any PDF in a dark, comfortable viewer with a single click.

HOW IT WORKS
• Viewing a PDF? Click the PDF Dark icon or press Alt+Shift+D.
• See a PDF link? Right-click it and choose "Open PDF in dark mode".
• Have a local file? Drop it onto the viewer or press Ctrl+O.

THREE DARK STYLES
• Invert: works on every PDF, including scanned pages, and keeps colors recognizable.
• Smart: redraws text light-on-dark and leaves photos untouched.
• Off: the original colors, one keypress away.

POWER FEATURES
• Command palette (Ctrl+K): fuzzy-search every command, heading and highlight
• Highlights and notes in four colors, exportable to Markdown
• Read aloud that outlines each sentence and follows along. On-device voices by default
• Themes: OLED black, Midnight, Solarized, Sepia, Dracula, Matrix, Amber terminal
• Reading ruler, auto-scroll teleprompter and automatic warmth after sunset
• "Time left" estimate based on your reading pace

MADE FOR LONG READING
• Brightness, contrast and warmth sliders for night reading
• Reopens each document where you left off
• Table of contents and page thumbnails sidebar
• Two-page view, rotation and full-screen presentation mode
• Find in document, zoom, page labels and password-protected PDFs
• Keyboard shortcuts for everything (press ? to see them)

PRIVATE AND SECURE BY DESIGN
• No standing access to any website. PDF Dark can only read the tab you click it on, at the moment you click it.
• Never reads or changes the web pages you visit (no content scripts).
• Doesn't run JavaScript embedded in PDFs.
• No analytics, no ads, no remote code. Rendering uses Mozilla's open-source PDF.js, bundled into the extension.
• Your settings and reading positions stay in your browser.

## Search terms (up to 7)
dark mode pdf, pdf dark mode, night mode pdf, pdf reader, pdf viewer, dark reader pdf, eye strain

## Permission justifications (reviewers ask for these)
| Permission | Why it's needed |
|---|---|
| activeTab | When the user clicks the toolbar icon, lets the extension download the PDF in the current tab so it can be shown in the dark viewer. There is no access to any other tab or site. |
| contextMenus | Adds a single "Open PDF in dark mode" item to the right-click menu on links. |
| storage | Saves display preferences, highlights and notes, and optionally reading positions (page and zoom, keyed by a content hash) locally. Nothing is synced or sent anywhere. |
| optional_host_permissions (http/https) | Never granted at install. Requested for a single site only when the user clicks "Allow access to <site>", for example to reload a PDF after the one-time activeTab grant has expired. |
| 'wasm-unsafe-eval' in CSP | PDF.js uses bundled WebAssembly decoders (OpenJPEG, JBIG2) for some image formats inside PDFs. No remote code is loaded. |

## Single purpose (if asked)
Display PDF documents in a dark-mode viewer.

## Remote code
No. All JavaScript and WebAssembly ship inside the package. PDF.js 6.5.438 is unmodified and vendored from npm (`pdfjs-dist`).

## Privacy
Doesn't collect personal data. Policy text is in `store/PRIVACY.md`. Host it somewhere public (for example the repo's GitHub page) and paste the URL.

## Assets in this folder
- `logo-300.png`: store logo (300×300)
- `screenshots/01–05.png`: 1280×800 screenshots
- `promo-small-440x280.png`: small promotional tile
- `promo-large-1400x560.png`: large promotional tile

## Notes for certification
To test: install the extension, open any public PDF, then click the PDF Dark toolbar icon. Press D to cycle dark styles, S for the sidebar, ? for all shortcuts.
