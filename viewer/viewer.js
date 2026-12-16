import * as pdfjsLib from '../lib/pdf.min.mjs';
import { takePdf, putPdf } from '../shared/store.js';
import { sniffKind, kindFromName, FILE_ACCEPT, DOC_KINDS } from '../shared/kinds.js';
import { listSites, disableSite } from '../shared/sites.js';
import { Sidebar } from './sidebar.js';
import { THEMES, themeOf, pageColorsFor, applyThemeCss } from './themes.js';
import { Highlights, HL_COLORS } from './highlights.js';
import { ReadAloud } from './speech.js';
import { Palette } from './palette.js';
import { ReadingRuler, AutoScroll, circadianWarmth, ReadingPace } from './extras.js';
import {
  TUNE_DEFAULTS, loadPrefs, savePref, applyTune, getPosition, savePosition, clearPositions,
} from './prefs.js';

// pdf_viewer.mjs reads the core library from globalThis.pdfjsLib.
globalThis.pdfjsLib = pdfjsLib;
const {
  PDFViewer, EventBus, PDFLinkService, PDFFindController, LinkTarget, ScrollMode, SpreadMode,
} = await import('../lib/pdf_viewer.mjs');

const LIB = chrome.runtime.getURL('lib/');
pdfjsLib.GlobalWorkerOptions.workerSrc = LIB + 'pdf.worker.min.mjs';

const MAX_BYTES = 300 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODES = ['invert', 'smart', 'off'];

const $ = (id) => document.getElementById(id);
const container = $('viewerContainer');

const state = {
  mode: 'invert',
  doc: null,
  fp: null,
  loadingTask: null,
  fileName: 'document.pdf',
  restore: null,
  prePresent: null,
  resume: true,
  tune: { ...TUNE_DEFAULTS },
  theme: 'classic',
  circadian: false,
  title: 'document',
};
const smartColors = () => (state.mode === 'smart' ? pageColorsFor(state.theme) : null);

// ---------- viewer setup ----------
const eventBus = new EventBus();
const linkService = new PDFLinkService({
  eventBus,
  externalLinkTarget: LinkTarget.BLANK,
  externalLinkRel: 'noopener noreferrer nofollow',
});
const findController = new PDFFindController({ eventBus, linkService });
const viewer = new PDFViewer({
  container,
  viewer: $('viewer'),
  eventBus,
  linkService,
  findController,
  annotationMode: pdfjsLib.AnnotationMode.ENABLE, // links shown, forms not interactive, no JS
  pageColors: null,
});
linkService.setViewer(viewer);

const sidebar = new Sidebar({
  root: $('sidebar'),
  viewer,
  linkService,
  eventBus,
  getPageColors: smartColors,
});

// ---------- v2 features ----------
const highlights = new Highlights({ viewer, onChange: renderNotes });
const readAloud = new ReadAloud({
  viewer,
  ui: {
    bar: $('ttsBar'), playBtn: $('ttsPlay'), prevBtn: $('ttsPrev'), nextBtn: $('ttsNext'),
    stopBtn: $('ttsStop'), rate: $('ttsRate'), voice: $('ttsVoice'), online: $('ttsOnline'), status: $('ttsStatus'),
  },
  onState: (on) => $('speakBtn').setAttribute('aria-pressed', String(on)),
});
const ruler = new ReadingRuler(container);
const autoScroll = new AutoScroll(container, (on, speed) => {
  $('scrollBtn').setAttribute('aria-pressed', String(on));
  if (on) toast(`Auto-scroll · ${speed} px/s   ([ slower · ] faster · A stop)`);
});
const pace = new ReadingPace();

eventBus.on('pagerendered', ({ pageNumber }) => {
  highlights.renderPage(pageNumber);
  readAloud.redraw();
});

eventBus.on('pagesinit', () => {
  const r = state.restore;
  state.restore = null;
  viewer.currentScaleValue = r?.scale ?? 'page-width';
  if (r?.rotation) viewer.pagesRotation = r.rotation;
  if (r?.page) viewer.currentPageNumber = r.page;
});
eventBus.on('pagechanging', ({ pageNumber }) => {
  $('pageInput').value = pageNumber;
  $('prevBtn').disabled = pageNumber <= 1;
  $('nextBtn').disabled = pageNumber >= viewer.pagesCount;
  rememberPosition();
  pace.visit(pageNumber);
  updateEta();
});
eventBus.on('scalechanging', ({ presetValue, scale }) => {
  syncScaleSelect(presetValue, scale);
  rememberPosition();
});
eventBus.on('updatefindmatchescount', ({ matchesCount }) => showFindCount(matchesCount));
eventBus.on('updatefindcontrolstate', ({ state: s, matchesCount }) => {
  if (s === 1 /* NOT_FOUND */) $('findStatus').textContent = 'No matches';
  else showFindCount(matchesCount);
});

function rememberPosition() {
  if (!state.resume || !state.fp || state.prePresent || !viewer.pagesCount) return;
  savePosition(state.fp, { page: viewer.currentPageNumber, scale: viewer.currentScaleValue });
}

function updateEta() {
  const m = state.doc ? pace.minutesLeft(viewer.currentPageNumber, state.doc.numPages) : null;
  $('eta').textContent = m == null ? '' : m < 1 ? '· almost done' : `· ~${m} min left`;
}
setInterval(updateEta, 15_000);

function showFindCount(m) {
  $('findStatus').textContent = m && m.total ? `${m.current} of ${m.total}` : '';
}

function syncScaleSelect(preset, scale) {
  const sel = $('scaleSelect');
  const custom = $('customScale');
  const value = preset ?? String(+scale.toFixed(2));
  if ([...sel.options].some((o) => o.value === value && o !== custom)) {
    custom.hidden = true;
    sel.value = value;
  } else {
    custom.hidden = false;
    custom.textContent = `${Math.round(scale * 100)}%`;
    sel.value = 'custom';
  }
}

/** Re-apply preset zoom (fit width etc.) after the container changes size. */
function refit() {
  requestAnimationFrame(() => setTimeout(() => {
    const v = viewer.currentScaleValue;
    if (state.doc && typeof v === 'string' && isNaN(Number(v))) viewer.currentScaleValue = v;
  }, 170));
}

// ---------- dark modes ----------
function applyMode(mode, { persist = true, rerender = true } = {}) {
  const prev = state.mode;
  state.mode = mode;
  document.body.dataset.mode = mode;
  for (const b of $('modeGroup').querySelectorAll('button')) {
    b.setAttribute('aria-checked', String(b.dataset.mode === mode));
  }
  viewer.pageColors = smartColors();
  if (persist) savePref('mode', mode);
  // Smart mode changes how the canvas is drawn, so pages must be re-rendered.
  if (rerender && state.doc && (prev === 'smart') !== (mode === 'smart')) {
    rerenderPages();
  }
}

function rerenderPages() {
  if (!state.doc) return;
  state.restore = state.restore || {
    page: viewer.currentPageNumber,
    scale: viewer.currentScaleValue,
    rotation: viewer.pagesRotation,
  };
  viewer.setDocument(state.doc);
  sidebar.rerenderThumbs();
}

function applyTheme(id, { persist = true } = {}) {
  state.theme = THEMES[id] ? id : 'classic';
  applyThemeCss(state.theme);
  $('themeSelect').value = state.theme;
  viewer.pageColors = smartColors();
  if (persist) {
    savePref('theme', state.theme);
    if (state.mode === 'smart') rerenderPages();
  }
}

$('themeSelect').replaceChildren(...Object.entries(THEMES).map(([id, t]) => {
  const o = document.createElement('option');
  o.value = id;
  o.textContent = t.name;
  return o;
}));
$('themeSelect').addEventListener('change', (e) => applyTheme(e.target.value));

$('modeGroup').addEventListener('click', (e) => {
  const mode = e.target.closest('button')?.dataset.mode;
  if (mode && mode !== state.mode) applyMode(mode);
});

// ---------- night tuning (brightness / contrast / warmth) ----------
const TUNE_KEYS = ['brightness', 'contrast', 'warmth'];

function renderTune() {
  const effective = { ...state.tune };
  if (state.circadian) effective.warmth = circadianWarmth();
  for (const k of TUNE_KEYS) {
    $(k).value = effective[k];
    $(`${k}Out`).textContent = `${effective[k]}%${k === 'warmth' && state.circadian ? ' (auto)' : ''}`;
  }
  $('warmth').disabled = state.circadian;
  $('circadian').checked = state.circadian;
  applyTune(effective);
}
$('circadian').addEventListener('change', (e) => {
  state.circadian = e.target.checked;
  savePref('circadian', state.circadian);
  renderTune();
});
setInterval(() => state.circadian && renderTune(), 60_000);

for (const k of TUNE_KEYS) {
  $(k).addEventListener('input', (e) => {
    state.tune[k] = Number(e.target.value);
    renderTune();
    savePref('tune', state.tune);
  });
}
$('tuneReset').addEventListener('click', () => {
  state.tune = { ...TUNE_DEFAULTS };
  state.circadian = false;
  savePref('circadian', false);
  applyTheme('classic');
  renderTune();
  savePref('tune', state.tune);
});

function toggleTunePanel(force) {
  const open = force ?? $('tunePanel').hidden;
  $('tunePanel').hidden = !open;
  $('tuneBtn').setAttribute('aria-expanded', String(open));
}
$('tuneBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  toggleTunePanel();
});
$('tunePanel').addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => toggleTunePanel(false));

// ---------- sidebar / layout / presentation ----------
function toggleSidebar(force) {
  const on = sidebar.toggle(force);
  savePref('sidebar', on);
  refit();
}
$('sidebarBtn').addEventListener('click', () => toggleSidebar());

function rotate() {
  if (state.doc) viewer.pagesRotation = (viewer.pagesRotation + 90) % 360;
}
$('speakBtn').addEventListener('click', () => toggleSpeech());
$('rulerBtn').addEventListener('click', () => toggleRuler());
$('scrollBtn').addEventListener('click', () => autoScroll.toggle());
$('paletteBtn').addEventListener('click', () => palette.open());

function toggleSpeech() {
  if (!state.doc) return;
  if (readAloud.active) readAloud.togglePause();
  else readAloud.start();
}
function toggleRuler() {
  $('rulerBtn').setAttribute('aria-pressed', String(ruler.toggle()));
}
$('rotateBtn').addEventListener('click', rotate);

function setSpread(on, persist = true) {
  viewer.spreadMode = on ? SpreadMode.ODD : SpreadMode.NONE;
  $('spreadBtn').setAttribute('aria-pressed', String(on));
  if (persist) savePref('spread', on);
  refit();
}
$('spreadBtn').addEventListener('click', () => setSpread(viewer.spreadMode === SpreadMode.NONE));

async function togglePresentation() {
  if (document.fullscreenElement) return document.exitFullscreen();
  if (!state.doc) return;
  state.prePresent = {
    scale: viewer.currentScaleValue,
    scroll: viewer.scrollMode,
    spread: viewer.spreadMode,
  };
  try {
    await container.requestFullscreen();
  } catch {
    state.prePresent = null;
  }
}
$('presentBtn').addEventListener('click', togglePresentation);

document.addEventListener('fullscreenchange', () => {
  const on = document.fullscreenElement === container;
  document.body.classList.toggle('presenting', on);
  const page = viewer.currentPageNumber;
  if (on) {
    viewer.scrollMode = ScrollMode.PAGE;
    viewer.spreadMode = SpreadMode.NONE;
    setTimeout(() => {
      viewer.currentScaleValue = 'page-fit';
      viewer.currentPageNumber = page;
    }, 100);
    container.focus();
  } else if (state.prePresent) {
    const p = state.prePresent;
    state.prePresent = null;
    viewer.scrollMode = p.scroll;
    viewer.spreadMode = p.spread;
    setTimeout(() => {
      viewer.currentScaleValue = p.scale;
      viewer.currentPageNumber = page;
    }, 100);
  }
});

// ---------- help / settings dialog ----------
$('helpBtn').addEventListener('click', openHelp);
function openHelp() {
  renderSites();
  $('helpDialog').showModal();
}
async function renderSites() {
  const sites = await listSites().catch(() => []);
  $('sitesEmpty').hidden = sites.length > 0;
  $('sitesList').replaceChildren(...sites.map((origin) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = origin.replace(/^https?:\/\//, '');
    const rm = document.createElement('button');
    rm.className = 'link danger';
    rm.textContent = 'Remove';
    rm.addEventListener('click', async () => {
      await disableSite(origin);
      renderSites();
    });
    li.append(name, rm);
    return li;
  }));
}
$('helpClose').addEventListener('click', () => $('helpDialog').close());
$('resumeToggle').addEventListener('change', (e) => {
  state.resume = e.target.checked;
  savePref('resume', state.resume);
});
$('clearPositions').addEventListener('click', async () => {
  await clearPositions();
  $('clearPositions').textContent = 'Forgotten ✓';
  setTimeout(() => ($('clearPositions').textContent = 'Forget all reading positions'), 2000);
});

// ---------- toast ----------
let toastTimer = 0;
function toast(text, action) {
  clearTimeout(toastTimer);
  $('toastText').textContent = text;
  const btn = $('toastAction');
  btn.hidden = !action;
  btn.onclick = null;
  if (action) {
    btn.textContent = action.label;
    btn.onclick = () => {
      $('toast').hidden = true;
      action.onClick();
    };
  }
  $('toast').hidden = false;
  toastTimer = setTimeout(() => ($('toast').hidden = true), 6000);
}

// ---------- loading ----------
function isPdf(bytes) {
  const head = bytes.subarray(0, Math.min(1024, bytes.length));
  for (let i = 0; i + 4 < head.length; i++) {
    if (head[i] === 0x25 && head[i + 1] === 0x50 && head[i + 2] === 0x44 && head[i + 3] === 0x46 && head[i + 4] === 0x2d) return true;
  }
  return false;
}

function nameFromUrl(href) {
  try {
    const u = new URL(href);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    if (last) return /\.pdf$/i.test(last) ? last : `${last}.pdf`;
  } catch { /* fall through */ }
  return 'document.pdf';
}

async function openBytes(bytes, fileName) {
  if (bytes.byteLength > MAX_BYTES) throw new Error('This PDF is larger than 300 MB.');
  if (!isPdf(bytes)) throw new Error("That file isn't a PDF.");
  hideNotice();

  if (state.loadingTask) await state.loadingTask.destroy().catch(() => {});
  if (state.doc) {
    viewer.setDocument(null);
    linkService.setDocument(null);
    findController.setDocument(null);
    await sidebar.setDocument(null);
    readAloud.setDocument(null);
    await state.doc.destroy().catch(() => {});
    state.doc = null;
    state.fp = null;
  }

  const task = pdfjsLib.getDocument({
    data: bytes,
    cMapUrl: LIB + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: LIB + 'standard_fonts/',
    wasmUrl: LIB + 'wasm/',
    iccUrl: LIB + 'iccs/',
    enableXfa: false,
  });
  task.onPassword = (update, reason) => {
    const msg = reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD
      ? 'Incorrect password. Try again:'
      : 'This PDF is password-protected. Password:';
    const pw = window.prompt(msg);
    if (pw === null) task.destroy();
    else update(pw);
  };
  state.loadingTask = task;

  const doc = await task.promise;
  state.loadingTask = null;
  state.doc = doc;
  state.fileName = fileName;
  state.fp = doc.fingerprints?.[0] || null;

  // Resume where the reader left off (looked up before pages initialise).
  const pos = state.resume ? await getPosition(state.fp) : null;
  const resumed = pos && pos.page > 1 && pos.page <= doc.numPages;
  state.restore = resumed ? { page: pos.page, scale: pos.scale } : null;

  viewer.setDocument(doc);
  linkService.setDocument(doc);
  findController.setDocument(doc);
  sidebar.setDocument(doc).catch(() => {});
  readAloud.setDocument(doc);
  highlights.setDocument(state.fp);
  pace.reset();
  updateEta();

  $('pageCount').textContent = `/ ${doc.numPages}`;
  $('pageInput').max = doc.numPages;
  $('saveBtn').disabled = false;

  if (resumed) {
    toast(`Resumed on page ${pos.page}`, {
      label: 'Start from page 1',
      onClick: () => {
        viewer.currentPageNumber = 1;
        container.scrollTop = 0;
      },
    });
  }

  let title = fileName;
  try {
    const { info } = await doc.getMetadata();
    if (info?.Title && !/^\s*(untitled|)\s*$/i.test(String(info.Title))) title = String(info.Title).trim();
  } catch { /* no metadata */ }
  state.title = title;
  document.title = `${title} — PDF Dark`;
  container.focus();
}

function readFileUrl(href) {
  // fetch() can't read file: URLs; XHR can, if "Allow access to file URLs" is on.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', href);
    xhr.responseType = 'arraybuffer';
    xhr.onload = () => (xhr.response && xhr.response.byteLength ? resolve(xhr.response) : reject(new Error('empty')));
    xhr.onerror = () => reject(new Error('blocked'));
    xhr.send();
  });
}

async function loadFromSrc(href) {
  const url = new URL(href);
  if (url.protocol === 'file:') {
    try {
      const buf = await readFileUrl(url.href);
      return openBytes(new Uint8Array(buf), nameFromUrl(url.href));
    } catch {
      const allowed = await chrome.extension.isAllowedFileSchemeAccess().catch(() => false);
      return showNotice(
        allowed
          ? "Couldn't read that local file."
          : 'To open local files directly, turn on "Allow access to file URLs" for PDF Dark in edge://extensions.\nOr just pick the file:',
        [
          { label: 'Choose file…', onClick: () => $('fileInput').click() },
          ...(!allowed ? [{ label: 'Open extension settings', secondary: true, onClick: openExtensionSettings }] : []),
        ],
      );
    }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return showNotice('Unsupported address.', [{ label: 'Choose file…', onClick: () => $('fileInput').click() }]);
  }

  try {
    const res = await fetch(url.href, { credentials: 'include' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    return openBytes(new Uint8Array(buf), nameFromUrl(url.href));
  } catch (err) {
    if (err instanceof Error && /PDF|300 MB/.test(err.message)) throw err;
    const origin = `${url.origin}/*`;
    const has = await chrome.permissions.contains({ origins: [origin] }).catch(() => false);
    const actions = [];
    if (!has) {
      actions.push({
        label: `Allow access to ${url.host}`,
        onClick: async () => {
          const ok = await chrome.permissions.request({ origins: [origin] }).catch(() => false);
          if (ok) loadFromSrc(href).catch(showError);
        },
      });
    }
    actions.push({ label: 'View original', secondary: true, onClick: () => location.assign(url.href) });
    showNotice(
      has
        ? `Couldn't download the PDF from ${url.host}.`
        : `PDF Dark needs one-time permission to download this PDF from ${url.host}.\n(Tip: clicking the toolbar icon while viewing a PDF avoids this.)`,
      actions,
    );
  }
}

function openExtensionSettings() {
  chrome.tabs.create({ url: `edge://extensions/?id=${chrome.runtime.id}` }).catch(() =>
    chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }));
}

// ---------- notices ----------
function showNotice(text, actions = []) {
  $('noticeText').textContent = text;
  $('noticeActions').replaceChildren(
    ...actions.map(({ label, onClick, secondary }) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (secondary) b.className = 'secondary';
      b.addEventListener('click', onClick);
      return b;
    }),
  );
  $('notice').hidden = false;
}
function hideNotice() {
  $('notice').hidden = true;
}
function showError(err) {
  console.error(err);
  const msg = err?.name === 'PasswordException' ? 'Password required to open this PDF.' : err?.message || String(err);
  showNotice(`Couldn't open this PDF.\n${msg}`, [{ label: 'Choose another file…', onClick: () => $('fileInput').click() }]);
}

// ---------- controls ----------
$('openBtn').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (file) openLocalFile(file);
});

async function openLocalFile(file) {
  try {
    if (file.size > MAX_BYTES) throw new Error('This file is larger than 300 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffKind(bytes, file.name, file.type);
    if (DOC_KINDS.includes(kind)) return handOffToDocViewer(bytes, file.name, kind);
    if (kind !== 'pdf') {
      throw new Error(/\.doc$/i.test(file.name)
        ? 'Old .doc files aren\'t supported. Save it as .docx or PDF first.'
        : 'PDF Dark opens PDF, DOCX, Markdown, TXT and CSV files.');
    }
    await openBytes(bytes, file.name);
    history.replaceState(null, '', location.pathname);
  } catch (err) {
    showError(err);
  }
}

async function handOffToDocViewer(bytes, name, kind) {
  const id = crypto.randomUUID();
  await putPdf(id, `file:///${encodeURIComponent(name)}`, bytes.buffer, kind);
  location.assign(chrome.runtime.getURL(`viewer/doc.html#${new URLSearchParams({ id })}`));
}

$('prevBtn').addEventListener('click', () => viewer.previousPage());
$('nextBtn').addEventListener('click', () => viewer.nextPage());
$('pageInput').addEventListener('change', (e) => {
  const n = Math.trunc(Number(e.target.value));
  if (state.doc && n >= 1 && n <= state.doc.numPages) viewer.currentPageNumber = n;
  else e.target.value = viewer.currentPageNumber;
});
$('zoomInBtn').addEventListener('click', () => viewer.increaseScale());
$('zoomOutBtn').addEventListener('click', () => viewer.decreaseScale());
$('scaleSelect').addEventListener('change', (e) => {
  if (e.target.value !== 'custom') viewer.currentScaleValue = e.target.value;
});

function dispatchFind(type, findPrevious = false) {
  eventBus.dispatch('find', {
    source: null,
    type,
    query: $('findInput').value,
    caseSensitive: false,
    entireWord: false,
    highlightAll: true,
    findPrevious,
    matchDiacritics: false,
  });
}
$('findInput').addEventListener('input', () => dispatchFind(''));
$('findInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') dispatchFind('again', e.shiftKey);
  if (e.key === 'Escape') {
    $('findInput').value = '';
    dispatchFind('');
    container.focus();
  }
});

$('saveBtn').addEventListener('click', saveCopy);
async function saveCopy() {
  if (!state.doc) return;
  const data = await state.doc.getData();
  const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = state.fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

window.addEventListener('keydown', (e) => {
  if ($('helpDialog').open || $('paletteDialog').open) return; // dialogs handle their own keys
  if (document.activeElement === $('hlNote')) {
    if (e.key === 'Escape') hideHlPop();
    return;
  }
  const t = e.target;
  const TEXTY = ['text', 'search', 'number', 'password', 'email', 'url'];
  const inField = (t instanceof HTMLInputElement && TEXTY.includes(t.type))
    || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

  if (mod) {
    const actions = {
      f: () => { $('findInput').focus(); $('findInput').select(); },
      o: () => $('fileInput').click(),
      s: saveCopy,
      '=': () => viewer.increaseScale(),
      '+': () => viewer.increaseScale(),
      '-': () => viewer.decreaseScale(),
      0: () => (viewer.currentScaleValue = 'page-width'),
      k: () => palette.open(),
      p: () => palette.open(),
    };
    if (actions[key]) {
      e.preventDefault();
      actions[key]();
    }
    return;
  }
  if (e.key === 'Escape' && (!$('selBar').hidden || !$('hlPop').hidden)) {
    hideSelBar();
    hideHlPop();
    return;
  }
  if (e.key === 'Escape' && !$('tunePanel').hidden) {
    toggleTunePanel(false);
    $('tuneBtn').focus();
    return;
  }
  if (inField || e.altKey) return;

  if (state.prePresent) {
    // Presentation: flip pages with arrows/space.
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) {
      e.preventDefault();
      return viewer.nextPage();
    }
    if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) {
      e.preventDefault();
      return viewer.previousPage();
    }
  }

  const actions = {
    d: () => applyMode(MODES[(MODES.indexOf(state.mode) + 1) % MODES.length]),
    j: () => viewer.nextPage(),
    k: () => viewer.previousPage(),
    h: () => highlightSelection('yellow'),
    n: () => openNotes(),
    l: toggleRuler,
    a: () => autoScroll.toggle(),
    '[': () => autoScroll.faster(-1),
    ']': () => autoScroll.faster(1),
    Home: () => state.doc && (viewer.currentPageNumber = 1),
    End: () => state.doc && (viewer.currentPageNumber = state.doc.numPages),
    s: () => toggleSidebar(),
    t: () => toggleTunePanel(),
    w: () => setSpread(viewer.spreadMode === SpreadMode.NONE),
    r: () => (e.shiftKey ? rotate() : toggleSpeech()),
    f: togglePresentation,
    '?': openHelp,
    Escape: () => {
      toggleTunePanel(false);
      if (readAloud.active) readAloud.stop();
      if (autoScroll.running) autoScroll.toggle(false);
      if (ruler.on) toggleRuler();
    },
  };
  if (actions[key]) {
    e.preventDefault();
    actions[key]();
  }
});

// Ctrl+wheel zooms the document, not the page chrome.
container.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  if (e.deltaY < 0) viewer.increaseScale();
  else viewer.decreaseScale();
}, { passive: false });

// Drag & drop
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  dragDepth++;
  $('dropOverlay').hidden = false;
});
window.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    $('dropOverlay').hidden = true;
  }
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('dropOverlay').hidden = true;
  const file = e.dataTransfer?.files?.[0];
  if (file) openLocalFile(file);
});

// ---------- highlights: selection bar, popover, notes panel ----------
function selectionInDoc() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount || !sel.toString().trim()) return null;
  const node = sel.getRangeAt(0).commonAncestorContainer;
  const el = node.nodeType === 1 ? node : node.parentElement;
  return el && container.contains(el) && el.closest('.textLayer, .page, .pdfViewer') ? sel : null;
}

function placeFloating(el, rect, below = false) {
  el.hidden = false;
  const w = el.offsetWidth, h = el.offsetHeight;
  let x = rect.left + rect.width / 2 - w / 2;
  let y = below ? rect.bottom + 8 : rect.top - h - 8;
  if (y < 52) y = rect.bottom + 8;
  x = Math.max(8, Math.min(window.innerWidth - w - 8, x));
  y = Math.max(52, Math.min(window.innerHeight - h - 8, y));
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
}

function showSelBar() {
  const sel = selectionInDoc();
  if (!sel) return hideSelBar();
  const rects = [...sel.getRangeAt(0).getClientRects()].filter((r) => r.width > 0);
  if (!rects.length) return hideSelBar();
  hideHlPop();
  placeFloating($('selBar'), rects[0]);
}
function hideSelBar() {
  $('selBar').hidden = true;
}

container.addEventListener('mouseup', (e) => {
  setTimeout(() => {
    if (selectionInDoc()) return showSelBar();
    hideSelBar();
    const id = e.button === 0 ? highlights.hitTest(e.clientX, e.clientY) : null;
    if (id) openHlPop(id, e.clientX, e.clientY);
    else if (!$('hlPop').contains(e.target)) hideHlPop();
  }, 0);
});
document.addEventListener('selectionchange', () => {
  if (!$('selBar').hidden && !selectionInDoc()) hideSelBar();
});
container.addEventListener('scroll', () => {
  hideSelBar();
  hideHlPop();
}, { passive: true });

function highlightSelection(color, withNote = false) {
  if (!state.fp) return;
  const sel = selectionInDoc();
  const text = sel?.toString().trim();
  const created = highlights.addFromSelection(color);
  hideSelBar();
  if (!created.length) {
    if (!text) toast('Select some text first, then press H.');
    return;
  }
  if (withNote) {
    const el = document.querySelector(`.pdOverlay .hl[data-id="${created[0].id}"]`);
    const r = el?.getBoundingClientRect();
    if (r) openHlPop(created[0].id, r.left + r.width / 2, r.bottom, true);
  }
}

$('selBar').addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection
$('selBar').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.color) return highlightSelection(b.dataset.color);
  const act = b.dataset.act;
  if (act === 'note') return highlightSelection('yellow', true);
  if (act === 'copy') {
    const text = window.getSelection()?.toString() || '';
    await navigator.clipboard.writeText(text).catch(() => document.execCommand('copy'));
    hideSelBar();
    return toast('Copied');
  }
  if (act === 'speak') {
    const sel = selectionInDoc();
    const pageDiv = sel?.anchorNode?.parentElement?.closest('.page');
    const page = Number(pageDiv?.dataset.pageNumber) || viewer.currentPageNumber;
    const text = sel?.toString().trim();
    hideSelBar();
    window.getSelection()?.removeAllRanges();
    readAloud.start(page, text);
  }
});

let popId = null;
let noteTimer = 0;
function openHlPop(id, x, y, focusNote = false) {
  const h = highlights.get(id);
  if (!h) return;
  popId = id;
  $('hlNote').value = h.note || '';
  $('hlPop').querySelectorAll('.dot').forEach((d) => d.classList.toggle('active', d.dataset.color === h.color));
  placeFloating($('hlPop'), { left: x, right: x, top: y, bottom: y, width: 0 }, true);
  if (focusNote) $('hlNote').focus();
}
function hideHlPop() {
  if ($('hlPop').hidden) return;
  clearTimeout(noteTimer);
  if (popId) highlights.update(popId, { note: $('hlNote').value });
  $('hlPop').hidden = true;
  popId = null;
}
$('hlPop').addEventListener('mouseup', (e) => e.stopPropagation());
$('hlNote').addEventListener('input', () => {
  clearTimeout(noteTimer);
  const id = popId;
  noteTimer = setTimeout(() => id && highlights.update(id, { note: $('hlNote').value }), 400);
});
$('hlPop').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !popId) return;
  if (b.dataset.color) {
    highlights.update(popId, { color: b.dataset.color });
    $('hlPop').querySelectorAll('.dot').forEach((d) => d.classList.toggle('active', d === b));
  } else if (b.dataset.act === 'delete') {
    const id = popId;
    popId = null;
    $('hlPop').hidden = true;
    const h = highlights.get(id);
    highlights.remove(id);
    toast('Highlight deleted', { label: 'Undo', onClick: () => restoreHighlight(h) });
  } else if (b.dataset.act === 'copy') {
    await navigator.clipboard.writeText(highlights.get(popId)?.text || '').catch(() => {});
    toast('Copied');
  }
});
document.addEventListener('mousedown', (e) => {
  if (!$('hlPop').hidden && !$('hlPop').contains(e.target) && !container.contains(e.target)) hideHlPop();
});

function restoreHighlight(h) {
  if (!h) return;
  highlights.restore(h);
}

function openNotes() {
  sidebar.toggle(true);
  savePref('sidebar', true);
  sidebar.showTab('notes');
  refit();
}

function renderNotes() {
  const items = highlights.items;
  $('notesCount').textContent = items.length ? `(${items.length})` : '';
  const q = $('notesFilter').value.trim().toLowerCase();
  const shown = q ? items.filter((h) => (h.text + ' ' + h.note).toLowerCase().includes(q)) : items;
  $('notesEmpty').hidden = items.length > 0;
  $('exportNotes').disabled = !items.length;
  $('notesList').replaceChildren(...shown.map((h) => {
    const li = document.createElement('li');
    li.style.setProperty('--c', HL_COLORS[h.color].replace(/[\d.]+\)$/, '1)'));
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `Page ${h.page}`;
    const quote = document.createElement('div');
    quote.className = 'quote';
    quote.textContent = h.text;
    li.append(meta, quote);
    if (h.note) {
      const note = document.createElement('div');
      note.className = 'note';
      note.textContent = h.note;
      li.append(note);
    }
    li.addEventListener('click', () => goToHighlight(h));
    return li;
  }));
}
$('notesFilter').addEventListener('input', renderNotes);

function goToHighlight(h) {
  const [x1, , , y2] = h.rects[0];
  viewer.scrollPageIntoView({ pageNumber: h.page, destArray: [null, { name: 'XYZ' }, x1 - 20, y2 + 60, null] });
  setTimeout(() => {
    document.querySelectorAll(`.pdOverlay .hl[data-id="${h.id}"]`).forEach((el) => {
      el.animate([{ outline: '2px solid #fff' }, { outline: '2px solid transparent' }], { duration: 1200 });
    });
  }, 350);
}

$('exportNotes').addEventListener('click', exportNotes);
function exportNotes() {
  if (!highlights.count) return toast('No highlights to export yet.');
  const md = highlights.toMarkdown(state.title);
  const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.fileName.replace(/\.pdf$/i, '')} - highlights.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

// ---------- command palette ----------
const palette = new Palette({
  dialog: $('paletteDialog'),
  input: $('paletteInput'),
  list: $('paletteList'),
  getItems: paletteItems,
});

function paletteItems(q) {
  const C = 'Commands';
  const items = [];
  const n = Number(q);
  if (state.doc && Number.isInteger(n) && n >= 1 && n <= state.doc.numPages) {
    items.push({ group: 'Go to', label: `Page ${n}`, pin: 'top', run: () => (viewer.currentPageNumber = n) });
  }
  const pct = /^(\d{1,3})%$/.exec(q);
  if (pct) items.push({ group: 'Go to', label: `Zoom to ${pct[1]}%`, pin: 'top', run: () => (viewer.currentScaleValue = Number(pct[1]) / 100) });

  const cmd = (label, hint, run, boost = 0) => items.push({ group: C, label, hint, run, boost });
  cmd('Open a PDF…', 'Ctrl+O', () => $('fileInput').click());
  cmd(readAloud.active ? 'Pause / resume reading aloud' : 'Read aloud from this page', 'R', toggleSpeech, 5);
  cmd('Highlight selection', 'H', () => highlightSelection('yellow'));
  cmd('Show notes & highlights', 'N', openNotes);
  cmd('Export highlights as Markdown', '', exportNotes);
  cmd('Toggle reading ruler', 'L', toggleRuler);
  cmd(autoScroll.running ? 'Stop auto-scroll' : 'Start auto-scroll', 'A', () => autoScroll.toggle());
  cmd('Presentation mode', 'F', togglePresentation);
  cmd('Toggle sidebar', 'S', () => toggleSidebar());
  cmd('Two-page view', 'W', () => setSpread(viewer.spreadMode === SpreadMode.NONE));
  cmd('Rotate clockwise', 'Shift+R', rotate);
  cmd('Fit width', 'Ctrl+0', () => (viewer.currentScaleValue = 'page-width'));
  cmd('Fit page', '', () => (viewer.currentScaleValue = 'page-fit'));
  cmd('First page', 'Home', () => state.doc && (viewer.currentPageNumber = 1));
  cmd('Last page', 'End', () => state.doc && (viewer.currentPageNumber = state.doc.numPages));
  cmd('Brightness, warmth & theme…', 'T', () => toggleTunePanel(true));
  cmd(state.circadian ? 'Turn off auto warmth' : 'Turn on auto warmth after sunset', '', () => {
    state.circadian = !state.circadian;
    savePref('circadian', state.circadian);
    renderTune();
  });
  cmd('Save a copy', 'Ctrl+S', saveCopy);
  cmd('Keyboard shortcuts & settings', '?', openHelp);
  for (const m of MODES) cmd(`Style: ${m[0].toUpperCase()}${m.slice(1)}`, 'D', () => applyMode(m));
  for (const [id, t] of Object.entries(THEMES)) {
    items.push({ group: 'Themes', label: `Theme: ${t.name}`, hideWhenEmpty: true, run: () => applyTheme(id) });
  }
  for (const o of sidebar.flatOutline) {
    items.push({ group: 'Contents', label: o.title, hideWhenEmpty: true, run: o.go, boost: -o.depth * 5 });
  }
  for (const h of highlights.items) {
    items.push({
      group: 'Highlights',
      label: `p.${h.page} — ${h.text.slice(0, 90)}${h.note ? `  ✎ ${h.note.slice(0, 40)}` : ''}`,
      hideWhenEmpty: true,
      run: () => goToHighlight(h),
      boost: -10,
    });
  }
  if (q && state.doc) {
    items.push({ group: 'Search', label: `Find “${q}” in document`, pin: 'bottom', run: () => {
      $('findInput').value = q;
      dispatchFind('');
      $('findInput').focus();
    } });
  }
  return items;
}

// ---------- start ----------
let ownHashEdit = false;
window.addEventListener('hashchange', () => {
  if (ownHashEdit) return;
  loadFromHash().catch(showError);
});

async function loadFromHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  const id = params.get('id');
  const src = params.get('src');

  if (id && UUID_RE.test(id)) {
    // Remove the one-time id from the address so reloads fall back to src.
    ownHashEdit = true;
    history.replaceState(null, '', src ? `#${new URLSearchParams({ src })}` : location.pathname);
    ownHashEdit = false;
    const rec = await takePdf(id).catch(() => null);
    if (rec?.data && rec.kind && rec.kind !== 'pdf') return handOffToDocViewer(new Uint8Array(rec.data), nameFromUrl(rec.src), rec.kind);
    if (rec?.data) return openBytes(new Uint8Array(rec.data), nameFromUrl(rec.src));
  }
  if (src && DOC_KINDS.includes(kindFromName(src))) {
    return location.replace(chrome.runtime.getURL(`viewer/doc.html#${new URLSearchParams({ src })}`));
  }
  if (src) return loadFromSrc(src);

  if (params.get('notice') === 'fileaccess') {
    return showNotice(
      'PDF Dark can\'t see local files yet.\nTo open a PDF or document straight from its tab, turn on "Allow access to file URLs" for PDF Dark. Or pick the file here:',
      [
        { label: 'Choose file…', onClick: () => $('fileInput').click() },
        { label: 'Open extension settings', secondary: true, onClick: openExtensionSettings },
      ],
    );
  }

  showNotice('Open a PDF, DOCX, Markdown, TXT or CSV file to read it in dark mode.\nYou can also drop a file here. On any website, the toolbar button (Alt+Shift+D) makes the page itself dark.', [
    { label: 'Choose file…', onClick: () => $('fileInput').click() },
  ]);
}

async function start() {
  const prefs = await loadPrefs();
  state.resume = prefs.resume;
  state.tune = prefs.tune;
  state.circadian = prefs.circadian;
  applyTheme(prefs.theme, { persist: false });
  $('resumeToggle').checked = prefs.resume;
  renderTune();
  applyMode(MODES.includes(prefs.mode) ? prefs.mode : 'invert', { persist: false, rerender: false });
  if (prefs.sidebar) sidebar.toggle(true);
  if (prefs.spread) setSpread(true, false);
  await loadFromHash();
}

start().catch(showError);
