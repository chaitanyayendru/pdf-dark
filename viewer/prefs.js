// Small wrappers around chrome.storage.local: settings, night tuning, reading positions.
// Reading positions are keyed by the PDF's content fingerprint (a hash), never by URL.

const POS_KEY = 'positions';
const POS_MAX = 200;

export const TUNE_DEFAULTS = Object.freeze({ brightness: 100, contrast: 100, warmth: 0 });

export async function loadPrefs() {
  try {
    const s = await chrome.storage.local.get(['mode', 'sidebar', 'spread', 'tune', 'resume', 'theme', 'circadian']);
    return {
      mode: s.mode,
      sidebar: s.sidebar === true,
      spread: s.spread === true,
      tune: { ...TUNE_DEFAULTS, ...(s.tune || {}) },
      resume: s.resume !== false,
      theme: s.theme,
      circadian: s.circadian === true,
    };
  } catch {
    return { sidebar: false, spread: false, tune: { ...TUNE_DEFAULTS }, resume: true, circadian: false };
  }
}

export function savePref(key, value) {
  return chrome.storage.local.set({ [key]: value }).catch(() => {});
}

export function applyTune(t) {
  const filter = `brightness(${t.brightness / 100}) contrast(${t.contrast / 100}) sepia(${t.warmth / 100})`;
  document.documentElement.style.setProperty('--tune', filter);
}

export async function getPosition(fp) {
  if (!fp) return null;
  try {
    const { [POS_KEY]: all = {} } = await chrome.storage.local.get(POS_KEY);
    return all[fp] || null;
  } catch {
    return null;
  }
}

let saveTimer = 0;
export function savePosition(fp, pos) {
  if (!fp) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      const { [POS_KEY]: all = {} } = await chrome.storage.local.get(POS_KEY);
      all[fp] = { ...pos, t: Date.now() };
      let entries = Object.entries(all);
      if (entries.length > POS_MAX) {
        entries.sort((a, b) => b[1].t - a[1].t);
        entries = entries.slice(0, POS_MAX);
      }
      await chrome.storage.local.set({ [POS_KEY]: Object.fromEntries(entries) });
    } catch { /* best effort */ }
  }, 700);
}

export function clearPositions() {
  clearTimeout(saveTimer);
  return chrome.storage.local.remove(POS_KEY).catch(() => {});
}
