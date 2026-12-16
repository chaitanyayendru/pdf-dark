import { putPdf, purgeStale } from './shared/store.js';
import { sniffKind, kindFromName, viewerPageFor, OPENABLE_EXT } from './shared/kinds.js';
import { enableSite, disableSite, syncRegistrations } from './shared/sites.js';

const EXT_ORIGIN = chrome.runtime.getURL('');
const MAX_BYTES = 300 * 1024 * 1024;
const TITLE = 'PDF Dark (Alt+Shift+D)';
const MENU = {
  link: 'pdf-dark-open-link',
  open: 'pdf-dark-open-file',
  siteOn: 'pdf-dark-site-on',
  siteOff: 'pdf-dark-site-off',
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU.link,
      title: 'Open in dark mode',
      contexts: ['link'],
      targetUrlPatterns: ['http://*/*', 'https://*/*', 'file:///*'],
    });
    chrome.contextMenus.create({ id: MENU.siteOn, title: 'Always use dark mode on this site', contexts: ['action'] });
    chrome.contextMenus.create({ id: MENU.siteOff, title: 'Stop using dark mode on this site', contexts: ['action'] });
    chrome.contextMenus.create({ id: MENU.open, title: 'Open a file in the dark viewer…', contexts: ['action'] });
  });
  purgeStale().catch(() => {});
  syncRegistrations().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  purgeStale().catch(() => {});
  syncRegistrations().catch(() => {});
});

// Clear the per-tab "ON" badge when the tab navigates (the injected CSS is gone too).
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'loading') chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
});

// Toolbar click / Alt+Shift+D. activeTab gives temporary access to this tab only.
chrome.action.onClicked.addListener((tab) => handleClick(tab).catch((e) => console.error(e)));

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU.link && info.linkUrl) {
    let url;
    try { url = new URL(info.linkUrl); } catch { return; }
    openDocument(url, { tab, replace: false }).catch((e) => console.error(e));
  } else if (info.menuItemId === MENU.open) {
    openViewerPage('viewer/viewer.html', {}, tab, false);
  } else if (info.menuItemId === MENU.siteOn || info.menuItemId === MENU.siteOff) {
    // Keep the permission request first so it runs inside the click's user gesture.
    siteMenu(info.menuItemId === MENU.siteOn, tab).catch((e) => console.error(e));
  }
});

async function handleClick(tab) {
  if (!tab) return;
  if (tab.url?.startsWith(EXT_ORIGIN)) return;

  if (!tab.url) {
    // No URL means a page we can't see: a local file without "Allow access to file
    // URLs", or a protected browser page.
    const fileOk = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
    return openViewerPage('viewer/viewer.html', fileOk ? {} : { notice: 'fileaccess' }, tab, false);
  }

  let url;
  try { url = new URL(tab.url); } catch { return openViewerPage('viewer/viewer.html', {}, tab, false); }

  if (url.protocol === 'file:') {
    const kind = kindFromName(url.href);
    if (kind) return openViewerPage(viewerPageFor(kind), { src: url.href }, tab, true);
    if (await toggleSiteDark(tab)) return;
    return openViewerPage('viewer/viewer.html', {}, tab, false);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return openViewerPage('viewer/viewer.html', {}, tab, false); // edge://, about:, store pages
  }

  // A normal web page? Ask the page (no re-download). PDFs report application/pdf.
  if (!OPENABLE_EXT.test(url.pathname)) {
    const ct = await pageContentType(tab.id);
    if (ct && ct !== 'application/pdf' && /html|xml/.test(ct)) {
      await toggleSiteDark(tab);
      return;
    }
  }
  await openDocument(url, { tab, replace: true });
}

async function openDocument(url, { tab, replace }) {
  url.hash = '';
  const params = { src: url.href };
  let kind = kindFromName(url.href);

  if (url.protocol === 'http:' || url.protocol === 'https:') {
    // Fetch now, while the activeTab grant is valid; it ends when the tab navigates.
    try {
      const { data, contentType } = await fetchBytes(url.href);
      kind = sniffKind(new Uint8Array(data), url.href, contentType);
      if (kind === 'html') {
        return replace ? toggleSiteDark(tab) : notify(tab?.id, 'That link is a web page, not a document');
      }
      if (!kind) return notify(tab?.id, "PDF Dark can't open this file type");
      const id = crypto.randomUUID();
      await putPdf(id, url.href, data, kind);
      params.id = id;
    } catch (err) {
      if (err?.code === 'TOO_BIG') return notify(tab?.id, 'File is larger than 300 MB');
      // Otherwise the viewer retries and, if needed, asks for access to this site.
    }
  } else if (url.protocol !== 'file:') {
    return notify(tab?.id, 'Only web pages and local files are supported');
  }
  return openViewerPage(viewerPageFor(kind || 'pdf'), params, tab, replace);
}

function openViewerPage(page, params, tab, replace) {
  const qs = new URLSearchParams(params).toString();
  const url = chrome.runtime.getURL(page) + (qs ? `#${qs}` : '');
  if (replace && tab?.id != null) return chrome.tabs.update(tab.id, { url });
  return chrome.tabs.create({ url, index: tab ? tab.index + 1 : undefined });
}

async function fetchBytes(href) {
  const res = await fetch(href, { credentials: 'include', redirect: 'follow' });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'HTTP' });
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw Object.assign(new Error('too big'), { code: 'TOO_BIG' });
  const data = await res.arrayBuffer();
  if (data.byteLength > MAX_BYTES) throw Object.assign(new Error('too big'), { code: 'TOO_BIG' });
  return { data, contentType: res.headers.get('content-type') || '' };
}

async function pageContentType(tabId) {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => document.contentType });
    return String(r?.result || '').toLowerCase();
  } catch {
    return null; // e.g. Edge's built-in PDF viewer can't be scripted — treat as a document
  }
}

/** Turns website dark mode on/off in one tab. Returns false if the page can't be changed. */
async function toggleSiteDark(tab) {
  const tabId = tab?.id;
  if (tabId == null) return false;
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const root = document.documentElement;
        const active = () => getComputedStyle(root).filter.includes('invert');
        if (active()) {
          root.dataset.pdfDark = 'off';
          return 'off';
        }
        if (root.dataset.pdfDark === 'off') {
          delete root.dataset.pdfDark;
          if (active()) return 'on';
        }
        return 'insert';
      },
    });
    let state = r?.result;
    if (state === 'insert') {
      await chrome.scripting.insertCSS({ target: { tabId }, files: ['content/site-dark.css'] });
      state = 'on';
    }
    await setOnBadge(tabId, state === 'on');
    return true;
  } catch {
    await notify(tabId, "This page can't be changed — browser and store pages are protected");
    return false;
  }
}

async function siteMenu(enable, tab) {
  let origin;
  try {
    const u = new URL(tab?.url || '');
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('unsupported');
    origin = u.origin;
  } catch {
    return notify(tab?.id, 'Always-dark works on http(s) websites only');
  }
  if (enable) {
    const ok = await enableSite(origin); // shows the browser's permission prompt
    if (!ok) return notify(tab.id, `Not enabled — access to ${new URL(origin).host} wasn't granted`);
    await chrome.tabs.reload(tab.id);
  } else {
    await disableSite(origin);
    await chrome.tabs.reload(tab.id);
  }
}

async function setOnBadge(tabId, on) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#3a4a66' });
    await chrome.action.setBadgeText({ tabId, text: on ? 'ON' : '' });
    await chrome.action.setTitle({ tabId, title: on ? 'PDF Dark: page is dark — click to undo' : TITLE });
  } catch { /* tab closed */ }
}

async function notify(tabId, message) {
  if (tabId == null) return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#b3261e' });
    await chrome.action.setBadgeText({ tabId, text: '!' });
    await chrome.action.setTitle({ tabId, title: `PDF Dark: ${message}` });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
      chrome.action.setTitle({ tabId, title: TITLE }).catch(() => {});
    }, 5000);
  } catch { /* tab closed */ }
}

// Test hook: lets the automated tests drive the click logic (no extra capability).
globalThis.__pdfDark = { handleClick, openDocument, toggleSiteDark };
