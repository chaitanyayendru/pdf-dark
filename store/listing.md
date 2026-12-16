# Store listing — copy/paste into Partner Center

## Name
PDF Dark — Dark Mode PDF Reader

## Category
Productivity

## Short description (summary)
Dark mode for PDFs, Word documents, text files and websites. Renders in your browser, with no tracking and no standing site access.

## Description
Late-night reading shouldn't mean staring at a white page. One click on PDF Dark makes whatever you're reading dark: a PDF, a Word document, a Markdown or text file, or the website itself.

HOW IT WORKS
• Viewing a PDF or document? Click the PDF Dark icon or press Alt+Shift+D. It reopens in a dark viewer.
• On a normal website? The same click turns the page dark. Click again to undo.
• Want a site always dark? Right-click the icon and choose "Always use dark mode on this site".
• See a link to a file? Right-click it and choose "Open in dark mode".
• Have a local file? Drop it onto the viewer or press Ctrl+O. PDF, DOCX, Markdown, TXT and CSV all work.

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
| activeTab | When the user clicks the toolbar icon, gives temporary access to the current tab only: to download the PDF/document shown there for the dark viewer, or to apply the dark stylesheet to the web page. No access to any other tab or site. |
| contextMenus | Adds "Open in dark mode" to the right-click menu on links, plus three items on the toolbar button's own menu (always dark on this site, stop, open a file). |
| scripting | Used only in the tab the user clicked (or a site they opted in to): inserts the dark-mode stylesheet `content/site-dark.css`, and runs a one-line check of the page type and whether dark mode is active. No page content is read or collected. |
| storage | Saves display preferences, the always-dark site list, highlights and notes, and optionally reading positions (page and zoom, keyed by a content hash) locally. Nothing is synced or sent anywhere. |
| optional_host_permissions (http/https) | Never granted at install. Requested for one site only when the user chooses "Always use dark mode on this site" or clicks "Allow access to <site>" in a viewer. Removing the site gives the access back. |
| 'wasm-unsafe-eval' in CSP | PDF.js uses bundled WebAssembly decoders (OpenJPEG, JBIG2) for some image formats inside PDFs. No remote code is loaded. |

## Single purpose (if asked)
Dark mode for reading: show PDFs, documents and web pages in dark colors to reduce eye strain.

## Remote code
No. All JavaScript and WebAssembly ship inside the package: PDF.js 6.5.438, mammoth 1.13.1, marked 18.4.2 and DOMPurify 3.5.1, all unmodified and vendored from npm.

## Privacy
Doesn't collect personal data. Policy text is in `store/PRIVACY.md`. Host it somewhere public (for example the repo's GitHub page) and paste the URL.

## Assets in this folder
- `logo-300.png`: store logo (300×300)
- `screenshots/01–05.png`: 1280×800 screenshots
- `promo-small-440x280.png`: small promotional tile
- `promo-large-1400x560.png`: large promotional tile

## Notes for certification
To test: (1) open any public PDF and click the PDF Dark toolbar icon to see the dark viewer; press D to cycle styles, ? for shortcuts. (2) Open any normal website and click the icon. The page turns dark, and a second click undoes it. (3) Right-click the icon → "Always use dark mode on this site". The browser asks for access to that one site. (4) Click Open in the viewer and pick a .docx or .md file.
