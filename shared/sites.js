// "Always dark" sites: opt-in, one origin at a time. Each needs the user to grant
// host access to that origin; the dark stylesheet is then registered for that
// origin only. Removing a site unregisters the stylesheet and revokes access.

const KEY = 'darkSites';
const CSS = 'content/site-dark.css';
const idFor = (origin) => `site-dark:${origin}`;

export function originPattern(origin) {
  return `${origin}/*`;
}

export async function listSites() {
  const { [KEY]: list = [] } = await chrome.storage.local.get(KEY);
  return Array.isArray(list) ? list : [];
}

export async function isAlwaysDark(origin) {
  return (await listSites()).includes(origin);
}

/** Must be called from a user gesture (permission prompt). Returns true if enabled. */
export async function enableSite(origin) {
  const granted = await chrome.permissions.request({ origins: [originPattern(origin)] });
  if (!granted) return false;
  await register(origin);
  const list = await listSites();
  if (!list.includes(origin)) await chrome.storage.local.set({ [KEY]: [...list, origin].sort() });
  return true;
}

export async function disableSite(origin) {
  try { await chrome.scripting.unregisterContentScripts({ ids: [idFor(origin)] }); } catch { /* not registered */ }
  const list = (await listSites()).filter((o) => o !== origin);
  await chrome.storage.local.set({ [KEY]: list });
  // Revoke the host grant unless the PDF viewer also uses it for downloads; the user
  // granted it for this feature, so give it back.
  try { await chrome.permissions.remove({ origins: [originPattern(origin)] }); } catch { /* ignore */ }
}

/** Re-register stylesheets for every saved site that still has permission. */
export async function syncRegistrations() {
  const list = await listSites();
  const keep = [];
  for (const origin of list) {
    const ok = await chrome.permissions.contains({ origins: [originPattern(origin)] }).catch(() => false);
    if (!ok) continue; // user revoked access in browser settings
    keep.push(origin);
    await register(origin);
  }
  if (keep.length !== list.length) await chrome.storage.local.set({ [KEY]: keep });
}

async function register(origin) {
  const id = idFor(origin);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] }).catch(() => []);
  if (existing.length) return;
  await chrome.scripting.registerContentScripts([{
    id,
    matches: [originPattern(origin)],
    css: [CSS],
    runAt: 'document_start',
    allFrames: false,
    persistAcrossSessions: true,
  }]);
}
