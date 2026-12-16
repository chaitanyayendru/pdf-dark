# Changelog

## [2.1.0] - 2026-12-16
### Added
- **The toolbar button works on any tab.** PDFs open in the dark viewer, Word/Markdown/text/CSV files open in the new document viewer, and normal websites turn dark in place. Click again to undo; the badge shows **ON** while a page is dark
- **Dark document viewer** for DOCX, Markdown, TXT/log and CSV/TSV, with themes (including Paper), font size, serif or sans, line width and a headings outline. Output is sanitized with DOMPurify
- **Always-dark websites**, opt-in per site from the toolbar button's right-click menu. Manage them under **?**
- **The Open button and drag-and-drop** accept documents as well as PDFs
### Fixed
- Clicking the toolbar button on a local file without *Allow access to file URLs* now explains what to turn on, instead of showing an empty viewer
### Security
- New `scripting` permission, used only to insert the dark stylesheet into the tab you click and to check the page type. Still no standing site access and no static content scripts

## [2.0.0] - 2026-12-12
### Added
- **Command palette** (Ctrl+K): fuzzy search over commands, headings, highlights and themes. Type a number to jump to that page, or `150%` to zoom
- **Highlights and notes**: four colors, notes, undoable delete. They're anchored in PDF coordinates, so they survive zoom and rotation
- **Notes panel** with filtering and **Markdown export**
- **Read aloud** with live sentence outline and auto-follow. On-device voices by default; online voices are opt-in
- **Themes**: OLED black, Midnight blue, Solarized, Sepia night, Dracula, Matrix, Amber terminal, in both Invert and Smart styles
- **Reading ruler**, **auto-scroll teleprompter**, **auto warmth after sunset** and a **time-left** estimate
### Changed
- Rotate moved to Shift+R, because R now starts read aloud

## [1.1.0] - 2026-12-06
### Added
- Contents and thumbnails sidebar, brightness, contrast and warmth sliders, resume-where-you-left-off, two-page view, rotate, presentation mode, shortcuts dialog
- Toolbar icon on a non-PDF page opens an empty viewer

## [1.0.0] - 2026-12-06
### Added
- Dark PDF viewer (Invert / Smart / Off) built on vendored PDF.js 6.5.438, opened via the toolbar icon, Alt+Shift+D or the right-click menu
