---
title: PDF Dark — Privacy Policy
permalink: /privacy
---

# Privacy Policy

_Last updated: December 16, 2026_

PDF Dark doesn't collect, transmit, sell or share any personal information.

**What the extension accesses**
- **The file you ask it to open** (PDF, Word, Markdown, text or CSV). This happens
  only when you click the extension, use its shortcut or its context-menu item, or
  open a file in a viewer. The file is downloaded directly from the site that hosts
  it, the same way your browser would download it. It's then rendered on your
  device and isn't sent anywhere else.
- **The website you make dark.** When you click the button on a normal web page,
  the extension adds a dark-mode stylesheet to that tab. It doesn't read, collect
  or send the page's content.
- **Sites you approve.** If you grant access to a specific site, the extension uses
  it only to download files you open from that site, or, for **Always dark** sites,
  to apply the dark stylesheet there. You can revoke it at any time from the
  extension's settings (**?**) or the browser's extension details page.

**What is stored, and where**
All of the following stays on your device, in the browser's extension storage:
- The list of websites you set to **Always dark**.
- Display preferences: dark mode style, brightness, contrast and warmth, sidebar
  and two-page layout.
- Reading positions, if you leave that feature on: the page number and zoom for up
  to 200 documents, each identified only by a hash of the PDF's contents. No URLs,
  file names or document text are stored. You can turn this off or erase it under
  **?** → **Reading position**.
- Highlights and notes you create. They're stored with the same content hash and
  never leave your browser unless you export them yourself.
- Temporary copies of PDFs, used only to pass a downloaded PDF to the viewer tab.
  Each copy is deleted as soon as the viewer opens it. Any copy that isn't opened
  is deleted within 10 minutes.

**Read aloud**
Read aloud uses your browser's built-in speech engine. By default, only voices that
run on your device are offered, so the text never leaves your computer. If you turn
on **Online voices**, the browser sends the text being read to its voice provider
(Microsoft, in Edge) to synthesize speech. That provider's privacy policy applies.
PDF Dark itself receives nothing.

**What the extension never does**
- It doesn't use analytics, telemetry, crash reporting or ads.
- It makes no network requests except to download the file you asked to open.
  (Online read-aloud voices are requested by the browser, and only if you turn them on.)
- It doesn't load remote code. All code is bundled in the extension.
- It doesn't run JavaScript embedded in PDFs.
- It doesn't read or modify any web page you visit.

Uninstalling the extension removes everything it stored.

Contact: open an issue at https://github.com/chaitanyayendru/pdf-dark/issues, or report security problems privately at https://github.com/chaitanyayendru/pdf-dark/security/advisories/new
