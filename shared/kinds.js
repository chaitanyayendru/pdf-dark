// Decides how to show a file: 'pdf' | 'docx' | 'md' | 'txt' | 'csv' | 'tsv' | 'html' | null.
// Magic bytes win over names; names and Content-Type break ties for text formats.

export const DOC_KINDS = ['docx', 'md', 'txt', 'csv', 'tsv'];
export const OPENABLE_EXT = /\.(pdf|docx|md|markdown|txt|text|log|csv|tsv)$/i;
export const FILE_ACCEPT = '.pdf,.docx,.md,.markdown,.txt,.text,.log,.csv,.tsv,application/pdf,'
  + 'application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/csv';

export function extOf(nameOrUrl = '') {
  let path = String(nameOrUrl);
  try { path = new URL(path).pathname; } catch { /* plain file name */ }
  const m = /\.([a-z0-9]+)$/i.exec(decodeURIComponentSafe(path));
  return m ? m[1].toLowerCase() : '';
}

/** Best guess from a name/URL alone (used before any bytes are available). */
export function kindFromName(nameOrUrl) {
  const ext = extOf(nameOrUrl);
  return EXT_KIND[ext] || null;
}

export function sniffKind(bytes, nameOrUrl = '', contentType = '') {
  const head = bytes.subarray(0, Math.min(bytes.length, 4096));
  const ct = String(contentType).toLowerCase();
  const ext = extOf(nameOrUrl);

  if (findAscii(head.subarray(0, 1024), '%PDF-') >= 0) return 'pdf';

  const isZip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
  if (isZip) {
    if (ext === 'docx' || ct.includes('wordprocessingml') || findAscii(head, 'word/') >= 0) return 'docx';
    return null; // other zip-based formats (xlsx, pptx, epub…) aren't supported
  }

  if (ct.includes('text/html') || ct.includes('xhtml')) return 'html';
  if (EXT_KIND[ext] && EXT_KIND[ext] !== 'pdf' && EXT_KIND[ext] !== 'docx') return EXT_KIND[ext];
  if (ct.includes('markdown')) return 'md';
  if (ct.includes('text/csv')) return 'csv';
  if (ct.includes('tab-separated')) return 'tsv';
  if (ct.startsWith('text/') && !ct.includes('html')) return 'txt';
  if (!ct && looksLikeText(head) && !/^\s*</.test(asciiStart(head))) return 'txt';
  return null;
}

export function viewerPageFor(kind) {
  return kind === 'pdf' ? 'viewer/viewer.html' : 'viewer/doc.html';
}

const EXT_KIND = {
  pdf: 'pdf', docx: 'docx', md: 'md', markdown: 'md',
  txt: 'txt', text: 'txt', log: 'txt', csv: 'csv', tsv: 'tsv',
};

function findAscii(bytes, needle) {
  outer: for (let i = 0; i + needle.length <= bytes.length; i++) {
    for (let k = 0; k < needle.length; k++) if (bytes[i + k] !== needle.charCodeAt(k)) continue outer;
    return i;
  }
  return -1;
}

function looksLikeText(head) {
  if (!head.length) return false;
  let bad = 0;
  for (const b of head) if (b === 0 || (b < 9) || (b > 13 && b < 32)) bad++;
  return bad / head.length < 0.01;
}

function asciiStart(head) {
  return String.fromCharCode(...head.subarray(0, 64));
}

function decodeURIComponentSafe(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}
