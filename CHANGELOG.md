# Changelog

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
