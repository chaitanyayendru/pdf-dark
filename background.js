import { putPdf, purgeStale } from './shared/store.js';

const VIEWER_URL = chrome.runtime.getURL('viewer/viewer.html');
const MAX_BYTES = 300 * 1024 * 1024;
const MENU_LINK = 'pdf-dark-open-link';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_LINK,
      title: 'Open PDF in dark mode',
      contexts: ['link'],
      targetUrlPatterns: ['http://*/*', 'https://*/*', 'file:///*'],
    });
  });
  purgeStale().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => purgeStale().catch(() => {}));

// Toolbar click / Alt+Shift+D: re-open the current tab's PDF in the dark viewer.
// activeTab grants temporary access to this tab's origin only for this click.
chrome.action.onClicked.addListener(async (tab) => {
  if (tab?.url?.startsWith(VIEWER_URL)) return;
  if (!tab?.url || !/^(https?|file):/i.test(tab.url)) return openBlankViewer(tab);
  await openInViewer(tab.url, { tabId: tab.id, replace: true, tab });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_LINK || !info.linkUrl) return;
  await openInViewer(info.linkUrl, { tabId: tab?.id, replace: false, index: tab ? tab.index + 1 : undefined });
});

async function openInViewer(rawUrl, { tabId, replace, index, tab }) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return flash(tabId, 'Not a valid URL');
  }
  url.hash = '';
  const params = new URLSearchParams({ src: url.href });

  if (url.protocol === 'http:' || url.protocol === 'https:') {
    // Fetch now, while the activeTab grant is valid; it ends when the tab navigates.
    try {
      const data = await fetchPdf(url.href);
      const id = crypto.randomUUID();
      await putPdf(id, url.href, data);
      params.set('id', id);
    } catch (err) {
      // Toolbar click on a normal web page: open an empty viewer (drop / pick a file).
      if (err?.code === 'NOT_PDF') return replace ? openBlankViewer(tab) : flash(tabId, 'That link is not a PDF');
      if (err?.code === 'TOO_BIG') return flash(tabId, 'PDF is larger than 300 MB');
      // Otherwise let the viewer retry and, if needed, ask for access to this site.
    }
  } else if (url.protocol !== 'file:') {
    return flash(tabId, 'Only web and local PDFs are supported');
  }

  const target = `${VIEWER_URL}#${params}`;
  if (replace && tabId != null) await chrome.tabs.update(tabId, { url: target });
  else await chrome.tabs.create({ url: target, index });
}

async function fetchPdf(href) {
  const res = await fetch(href, { credentials: 'include', redirect: 'follow' });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'HTTP' });
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw Object.assign(new Error('too big'), { code: 'TOO_BIG' });
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw Object.assign(new Error('too big'), { code: 'TOO_BIG' });
  if (!looksLikePdf(new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)))) {
    throw Object.assign(new Error('not pdf'), { code: 'NOT_PDF' });
  }
  return buf;
}

function openBlankViewer(tab) {
  return chrome.tabs.create({ url: VIEWER_URL, index: tab ? tab.index + 1 : undefined });
}

function looksLikePdf(head) {
  // "%PDF-" must appear within the first 1 KB (per spec tolerance).
  for (let i = 0; i + 4 < head.length; i++) {
    if (head[i] === 0x25 && head[i + 1] === 0x50 && head[i + 2] === 0x44 && head[i + 3] === 0x46 && head[i + 4] === 0x2d) return true;
  }
  return false;
}

async function flash(tabId, message) {
  if (tabId == null) return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#b3261e' });
    await chrome.action.setBadgeText({ tabId, text: '!' });
    await chrome.action.setTitle({ tabId, title: `PDF Dark: ${message}` });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
      chrome.action.setTitle({ tabId, title: 'PDF Dark (Alt+Shift+D)' }).catch(() => {});
    }, 4000);
  } catch {
    /* tab closed */
  }
}
