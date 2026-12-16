// Dark document viewer for DOCX, Markdown, plain text and CSV/TSV.
// Documents are converted to HTML locally and sanitized with DOMPurify before
// display. Remote images are never fetched (blocked by the page CSP as well).

import { marked } from '../lib/docs/marked.esm.js';
import DOMPurify from '../lib/docs/purify.es.mjs';
import { takePdf, putPdf } from '../shared/store.js';
import { sniffKind, kindFromName, DOC_KINDS } from '../shared/kinds.js';
import { THEMES } from './themes.js';
import { loadPrefs, savePref, applyTune } from './prefs.js';
import { circadianWarmth } from './extras.js';

const MAX_BYTES = 300 * 1024 * 1024;
const MAX_ROWS = 5000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAPER = { name: 'Paper (light)', page: '#fbfaf7', fg: '#1f1f23', bg: '#e9e7e2' };
const ALL_THEMES = { ...THEMES, paper: PAPER };
const KIND_LABEL = { docx: 'Word', md: 'Markdown', txt: 'Text', csv: 'CSV', tsv: 'TSV' };

const $ = (id) => document.getElementById(id);
const docEl = $('doc');
const state = { bytes: null, name: 'document', kind: null, theme: 'classic', size: 17, font: 'sans', width: 'normal' };

// ---------- preferences ----------
async function initPrefs() {
  const prefs = await loadPrefs();
  const s = await chrome.storage.local.get(['docTheme', 'docSize', 'docFont', 'docWidth']).catch(() => ({}));
  state.theme = ALL_THEMES[s.docTheme] ? s.docTheme : (ALL_THEMES[prefs.theme] ? prefs.theme : 'classic');
  state.size = clamp(Number(s.docSize) || 17, 12, 30);
  state.font = s.docFont === 'serif' ? 'serif' : 'sans';
  state.width = s.docWidth === 'wide' ? 'wide' : 'normal';
  const tune = { ...prefs.tune };
  if (prefs.circadian) tune.warmth = circadianWarmth();
  applyTune(tune);

  $('themeSelect').replaceChildren(...Object.entries(ALL_THEMES).map(([id, t]) => {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = t.name;
    return o;
  }));
  applyTheme(state.theme, false);
  applyType(false);
}

function applyTheme(id, persist = true) {
  state.theme = ALL_THEMES[id] ? id : 'classic';
  const t = ALL_THEMES[state.theme];
  const root = document.documentElement.style;
  root.setProperty('--doc-bg', t.page);
  root.setProperty('--doc-fg', t.fg);
  root.setProperty('--chrome-bg', t.bg);
  root.setProperty('color-scheme', state.theme === 'paper' ? 'light' : 'dark');
  $('themeSelect').value = state.theme;
  if (persist) savePref('docTheme', state.theme);
}

function applyType(persist = true) {
  document.documentElement.style.setProperty('--size', `${state.size}px`);
  document.body.dataset.font = state.font;
  document.body.dataset.width = state.width;
  $('sizeOut').textContent = `${state.size}px`;
  $('fontBtn').textContent = state.font === 'serif' ? 'Sans' : 'Serif';
  $('widthBtn').textContent = state.width === 'wide' ? 'Narrow' : 'Wide';
  if (persist) {
    savePref('docSize', state.size);
    savePref('docFont', state.font);
    savePref('docWidth', state.width);
  }
}

$('themeSelect').addEventListener('change', (e) => applyTheme(e.target.value));
$('smallerBtn').addEventListener('click', () => { state.size = clamp(state.size - 1, 12, 30); applyType(); });
$('biggerBtn').addEventListener('click', () => { state.size = clamp(state.size + 1, 12, 30); applyType(); });
$('fontBtn').addEventListener('click', () => { state.font = state.font === 'serif' ? 'sans' : 'serif'; applyType(); });
$('widthBtn').addEventListener('click', () => { state.width = state.width === 'wide' ? 'normal' : 'wide'; applyType(); });
$('outlineBtn').addEventListener('click', () => toggleOutline());

function toggleOutline(force) {
  const on = document.body.classList.toggle('outline-open', force);
  $('outlineBtn').setAttribute('aria-pressed', String(on));
}

// ---------- rendering ----------
const PURIFY = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'svg', 'math'],
  FORBID_ATTR: ['style', 'srcset'],
};
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A' && node.hasAttribute('href')) {
    const href = node.getAttribute('href');
    if (!href.startsWith('#')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer nofollow');
    }
  }
  if (node.tagName === 'IMG') {
    const src = node.getAttribute('src') || '';
    if (!/^data:image\/(png|jpe?g|gif|webp|bmp);/i.test(src)) {
      // Remote/relative images would leak a request (and the CSP blocks them anyway).
      node.setAttribute('data-remote-src', src.slice(0, 300));
      node.removeAttribute('src');
    }
  }
});

async function render(bytes, name, kind) {
  hideNotice();
  docEl.className = `kind-${kind}`;
  docEl.replaceChildren();
  state.bytes = bytes;
  state.name = name;
  state.kind = kind;

  if (kind === 'docx') {
    if (typeof window.mammoth?.convertToHtml !== 'function') throw new Error('DOCX support failed to load.');
    const { value } = await window.mammoth.convertToHtml(
      { arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) },
      { styleMap: ["p[style-name='Title'] => h1.doc-title:fresh", "p[style-name='Subtitle'] => p.doc-subtitle:fresh"] },
    );
    setSafeHtml(value);
  } else if (kind === 'md') {
    setSafeHtml(marked.parse(decode(bytes), { gfm: true, breaks: false, async: false }));
  } else if (kind === 'txt') {
    docEl.textContent = decode(bytes);
  } else if (kind === 'csv' || kind === 'tsv') {
    renderTable(decode(bytes), kind === 'tsv' ? '\t' : guessDelimiter(decode(bytes)));
  } else {
    throw new Error('Unsupported file type.');
  }

  for (const img of docEl.querySelectorAll('img[data-remote-src]')) {
    const span = document.createElement('span');
    span.className = 'remote-img';
    span.textContent = `🖼 ${img.getAttribute('alt') || 'image'} (remote image not loaded)`;
    img.replaceWith(span);
  }

  $('docTitle').textContent = titleFor(name);
  $('docKind').textContent = KIND_LABEL[kind] || '';
  document.title = `${titleFor(name)} — PDF Dark`;
  $('saveBtn').disabled = false;
  buildOutline();
  $('scroller').scrollTop = 0;
  $('scroller').focus();
}

function setSafeHtml(html) {
  const frag = DOMPurify.sanitize(html, { ...PURIFY, RETURN_DOM_FRAGMENT: true });
  docEl.replaceChildren(frag);
}

function renderTable(text, delim) {
  const rows = parseDelimited(text, delim);
  if (!rows.length) {
    docEl.textContent = '(empty file)';
    return;
  }
  const table = document.createElement('table');
  const thead = table.createTHead();
  const hr = thead.insertRow();
  hr.append(cell('th', '#', 'rownum'));
  for (const h of rows[0]) hr.append(cell('th', h));
  const tbody = table.createTBody();
  const body = rows.slice(1, MAX_ROWS + 1);
  body.forEach((r, i) => {
    const tr = tbody.insertRow();
    tr.append(cell('td', String(i + 1), 'rownum'));
    for (const v of r) tr.append(cell('td', v));
  });
  docEl.append(table);
  if (rows.length - 1 > MAX_ROWS) {
    const p = document.createElement('p');
    p.className = 'truncated';
    p.textContent = `Showing the first ${MAX_ROWS.toLocaleString()} of ${(rows.length - 1).toLocaleString()} rows.`;
    docEl.append(p);
  }
}

function cell(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

export function parseDelimited(text, delim = ',') {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"' && field === '') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
      if (rows.length > MAX_ROWS + 1) return rows.concat([[]]).slice(0, MAX_ROWS + 2);
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || r[0] !== '');
}

function guessDelimiter(text) {
  const line = text.split(/\r?\n/, 1)[0] || '';
  const counts = [',', ';', '\t', '|'].map((d) => [d, line.split(d).length]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 1 ? counts[0][0] : ',';
}

function decode(bytes) {
  const hasBom16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  return new TextDecoder(hasBom16 ? 'utf-16le' : 'utf-8').decode(bytes);
}

function buildOutline() {
  const heads = [...docEl.querySelectorAll('h1, h2, h3')].slice(0, 400);
  $('outlineEmpty').hidden = heads.length > 0;
  $('outlineList').replaceChildren(...heads.map((h, i) => {
    h.id ||= `h-${i}`;
    const a = document.createElement('a');
    a.className = `l${h.tagName[1]}`;
    a.textContent = h.textContent.trim() || '(untitled)';
    a.addEventListener('click', () => h.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    return a;
  }));
  if (heads.length >= 3 && !document.body.classList.contains('outline-open')) toggleOutline(true);
}

function titleFor(name) {
  return decodeSafe(name).replace(/^.*[\\/]/, '') || 'document';
}

// ---------- loading ----------
async function openBytes(bytes, name, kindHint) {
  if (bytes.byteLength > MAX_BYTES) throw new Error('This file is larger than 300 MB.');
  const kind = sniffKind(bytes, name, '') || kindHint;
  if (kind === 'pdf') return handOff(bytes, name, 'pdf');
  if (!DOC_KINDS.includes(kind)) {
    throw new Error(/\.doc$/i.test(name)
      ? "Old .doc files aren't supported. Save it as .docx or PDF first."
      : 'PDF Dark opens PDF, DOCX, Markdown, TXT and CSV files.');
  }
  await render(bytes, name, kind);
}

async function handOff(bytes, name, kind) {
  const id = crypto.randomUUID();
  await putPdf(id, `file:///${encodeURIComponent(titleFor(name))}`, bytes.buffer, kind);
  location.assign(chrome.runtime.getURL(`viewer/viewer.html#${new URLSearchParams({ id })}`));
}

function readFileUrl(href) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', href);
    xhr.responseType = 'arraybuffer';
    xhr.onload = () => (xhr.response?.byteLength ? resolve(xhr.response) : reject(new Error('empty')));
    xhr.onerror = () => reject(new Error('blocked'));
    xhr.send();
  });
}

async function loadFromSrc(href) {
  const url = new URL(href);
  const name = decodeSafe(url.pathname.split('/').pop() || 'document');
  if (url.protocol === 'file:') {
    try {
      return await openBytes(new Uint8Array(await readFileUrl(url.href)), name, kindFromName(name));
    } catch {
      return showNotice('To open local files directly, turn on "Allow access to file URLs" for PDF Dark in edge://extensions.\nOr pick the file:', [
        { label: 'Choose file…', onClick: () => $('fileInput').click() },
      ]);
    }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Unsupported address.');
  try {
    const res = await fetch(url.href, { credentials: 'include' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return await openBytes(bytes, name, sniffKind(bytes, url.href, res.headers.get('content-type') || ''));
  } catch (err) {
    if (/PDF Dark opens|\.doc files|300 MB/.test(err?.message || '')) throw err;
    const origin = `${url.origin}/*`;
    const has = await chrome.permissions.contains({ origins: [origin] }).catch(() => false);
    const actions = [];
    if (!has) {
      actions.push({
        label: `Allow access to ${url.host}`,
        onClick: async () => {
          if (await chrome.permissions.request({ origins: [origin] }).catch(() => false)) loadFromSrc(href).catch(showError);
        },
      });
    }
    actions.push({ label: 'View original', secondary: true, onClick: () => location.assign(url.href) });
    showNotice(has ? `Couldn't download the file from ${url.host}.` : `PDF Dark needs one-time permission to download this file from ${url.host}.`, actions);
  }
}

async function loadFromHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  const id = params.get('id');
  const src = params.get('src');
  if (id && UUID_RE.test(id)) {
    history.replaceState(null, '', src ? `#${new URLSearchParams({ src })}` : location.pathname);
    const rec = await takePdf(id).catch(() => null);
    if (rec?.data) return openBytes(new Uint8Array(rec.data), decodeSafe(rec.src.split('/').pop() || 'document'), rec.kind);
  }
  if (src) return loadFromSrc(src);
  showNotice('Open a DOCX, Markdown, TXT or CSV file (or a PDF) to read it in dark mode.', [
    { label: 'Choose file…', onClick: () => $('fileInput').click() },
  ]);
}

// ---------- notices / UI ----------
function showNotice(text, actions = []) {
  $('noticeText').textContent = text;
  $('noticeActions').replaceChildren(...actions.map(({ label, onClick, secondary }) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (secondary) b.className = 'secondary';
    b.addEventListener('click', onClick);
    return b;
  }));
  $('notice').hidden = false;
}
function hideNotice() { $('notice').hidden = true; }
function showError(err) {
  console.error(err);
  showNotice(`Couldn't open this file.\n${err?.message || err}`, [{ label: 'Choose another file…', onClick: () => $('fileInput').click() }]);
}

async function openLocalFile(file) {
  try {
    if (file.size > MAX_BYTES) throw new Error('This file is larger than 300 MB.');
    await openBytes(new Uint8Array(await file.arrayBuffer()), file.name, kindFromName(file.name));
    history.replaceState(null, '', location.pathname);
  } catch (err) {
    showError(err);
  }
}

$('openBtn').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (f) openLocalFile(f);
});
$('saveBtn').addEventListener('click', saveOriginal);
function saveOriginal() {
  if (!state.bytes) return;
  const url = URL.createObjectURL(new Blob([state.bytes]));
  const a = document.createElement('a');
  a.href = url;
  a.download = titleFor(state.name);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'o') { e.preventDefault(); $('fileInput').click(); }
  else if (mod && k === 's') { e.preventDefault(); saveOriginal(); }
  else if (mod && (k === '=' || k === '+')) { e.preventDefault(); $('biggerBtn').click(); }
  else if (mod && k === '-') { e.preventDefault(); $('smallerBtn').click(); }
  else if (!mod && !e.altKey && k === 's') toggleOutline();
  else if (!mod && !e.altKey && k === 'f') $('fontBtn').click();
  else if (!mod && !e.altKey && k === 'w') $('widthBtn').click();
  else if (!mod && !e.altKey && k === 't') {
    const ids = Object.keys(ALL_THEMES);
    applyTheme(ids[(ids.indexOf(state.theme) + 1) % ids.length]);
  }
});

let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  dragDepth++;
  $('dropOverlay').hidden = false;
});
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('dropOverlay').hidden = true; } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('dropOverlay').hidden = true;
  const f = e.dataTransfer?.files?.[0];
  if (f) openLocalFile(f);
});
window.addEventListener('hashchange', () => loadFromHash().catch(showError));

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function decodeSafe(s) { try { return decodeURIComponent(s); } catch { return s; } }

(async () => {
  await initPrefs();
  await loadFromHash();
})().catch(showError);
