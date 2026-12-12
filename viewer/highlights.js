// Local highlights & notes. Rectangles are stored in PDF user-space units, so they
// stay put at any zoom or rotation. Stored per document under its content hash.

export const HL_COLORS = {
  yellow: 'rgba(255, 214, 0, 0.32)',
  green: 'rgba(80, 220, 120, 0.30)',
  blue: 'rgba(90, 160, 255, 0.34)',
  pink: 'rgba(255, 90, 170, 0.32)',
};

const key = (fp) => `hl:${fp}`;

export class Highlights {
  #items = [];
  #fp = null;
  #saveTimer = 0;

  constructor({ viewer, onChange }) {
    this.viewer = viewer;
    this.onChange = onChange || (() => {});
  }

  get items() {
    return [...this.#items].sort((a, b) => a.page - b.page || b.rects[0][3] - a.rects[0][3]);
  }

  get count() {
    return this.#items.length;
  }

  async setDocument(fp) {
    this.#fp = fp;
    this.#items = [];
    if (fp) {
      try {
        const { [key(fp)]: list } = await chrome.storage.local.get(key(fp));
        if (Array.isArray(list)) this.#items = list.filter(validItem);
      } catch { /* storage unavailable */ }
    }
    this.renderAll();
    this.onChange();
  }

  /** Create highlight(s) from the current text selection. Returns created items. */
  addFromSelection(color = 'yellow') {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return [];
    const range = sel.getRangeAt(0);
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (!text) return [];

    const created = [];
    const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    const pages = [...document.querySelectorAll('.pdfViewer .page')].filter((p) => range.intersectsNode(p));
    for (const pageDiv of pages) {
      const n = Number(pageDiv.dataset.pageNumber);
      const pv = this.viewer.getPageView(n - 1);
      if (!pv?.viewport) continue;
      const box = pageDiv.getBoundingClientRect();
      const local = rects
        .filter((r) => r.top >= box.top - 2 && r.bottom <= box.bottom + 2)
        .map((r) => ({ l: r.left - box.left, t: r.top - box.top, r: r.right - box.left, b: r.bottom - box.top }));
      const merged = mergeLineRects(local);
      if (!merged.length) continue;
      const pdfRects = merged.map(({ l, t, r, b }) => {
        const [x1, y1] = pv.viewport.convertToPdfPoint(l, t);
        const [x2, y2] = pv.viewport.convertToPdfPoint(r, b);
        return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)].map(round2);
      });
      const pageText = pages.length > 1 ? textInPage(range, pageDiv) || text : text;
      created.push({
        id: crypto.randomUUID(),
        page: n,
        rects: pdfRects,
        text: pageText.slice(0, 4000),
        color: HL_COLORS[color] ? color : 'yellow',
        note: '',
        created: Date.now(),
      });
    }
    if (!created.length) return [];
    this.#items.push(...created);
    sel.removeAllRanges();
    for (const c of created) this.renderPage(c.page);
    this.#save();
    return created;
  }

  get(id) {
    return this.#items.find((h) => h.id === id) || null;
  }

  update(id, patch) {
    const h = this.get(id);
    if (!h) return;
    if (patch.color && HL_COLORS[patch.color]) h.color = patch.color;
    if (typeof patch.note === 'string') h.note = patch.note.slice(0, 10000);
    this.renderPage(h.page);
    this.#save();
  }

  restore(item) {
    if (!validItem(item) || this.get(item.id)) return;
    this.#items.push(item);
    this.renderPage(item.page);
    this.#save();
  }

  remove(id) {
    const h = this.get(id);
    if (!h) return;
    this.#items = this.#items.filter((x) => x.id !== id);
    this.renderPage(h.page);
    this.#save();
  }

  /** Which highlight (if any) sits under a viewport point. */
  hitTest(clientX, clientY) {
    for (const el of document.querySelectorAll('.pdOverlay .hl')) {
      const r = el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) return el.dataset.id;
    }
    return null;
  }

  renderAll() {
    const n = this.viewer.pagesCount || 0;
    for (let i = 1; i <= n; i++) this.renderPage(i);
  }

  renderPage(n) {
    const layer = overlayFor(this.viewer, n);
    if (!layer) return;
    const { el, viewport } = layer;
    el.querySelectorAll('.hl').forEach((x) => x.remove());
    for (const h of this.#items) {
      if (h.page !== n) continue;
      for (const r of h.rects) {
        const box = pdfRectToCss(viewport, r);
        const d = document.createElement('div');
        d.className = 'hl' + (h.note ? ' has-note' : '');
        d.dataset.id = h.id;
        d.style.left = `${box.left}px`;
        d.style.top = `${box.top}px`;
        d.style.width = `${box.width}px`;
        d.style.height = `${box.height}px`;
        d.style.background = HL_COLORS[h.color];
        el.append(d);
      }
    }
  }

  toMarkdown(title) {
    const lines = [`# ${title}`, '', `_Highlights exported from PDF Dark on ${new Date().toLocaleString()}_`, ''];
    let page = 0;
    for (const h of this.items) {
      if (h.page !== page) {
        page = h.page;
        lines.push(`## Page ${page}`, '');
      }
      lines.push(`> ${h.text.replace(/\n/g, ' ')}`);
      if (h.note) lines.push('', h.note.split('\n').map((l) => `- ${l}`).join('\n'));
      lines.push('');
    }
    if (!this.#items.length) lines.push('_No highlights yet._');
    return lines.join('\n');
  }

  #save() {
    this.onChange();
    if (!this.#fp) return;
    clearTimeout(this.#saveTimer);
    const fp = this.#fp;
    const data = this.#items;
    this.#saveTimer = setTimeout(() => {
      const op = data.length ? chrome.storage.local.set({ [key(fp)]: data }) : chrome.storage.local.remove(key(fp));
      op.catch(() => {});
    }, 300);
  }
}

// ---------- shared overlay helpers (also used by read-aloud) ----------

/** Ensures a positioned overlay layer between the canvas and text layer of page n. */
export function overlayFor(viewer, n) {
  const pv = viewer.getPageView?.(n - 1);
  if (!pv?.div || !pv.viewport) return null;
  let el = pv.div.querySelector(':scope > .pdOverlay');
  if (!el) {
    el = document.createElement('div');
    el.className = 'pdOverlay';
    const wrapper = pv.div.querySelector(':scope > .canvasWrapper');
    if (wrapper) wrapper.after(el);
    else pv.div.prepend(el);
  }
  return { el, viewport: pv.viewport, div: pv.div };
}

export function pdfRectToCss(viewport, [x1, y1, x2, y2]) {
  const [ax, ay] = viewport.convertToViewportPoint(x1, y1);
  const [bx, by] = viewport.convertToViewportPoint(x2, y2);
  return {
    left: Math.min(ax, bx),
    top: Math.min(ay, by),
    width: Math.abs(bx - ax),
    height: Math.abs(by - ay),
  };
}

function mergeLineRects(rects) {
  const sorted = rects.sort((a, b) => a.t - b.t || a.l - b.l);
  const out = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    const sameLine = last && Math.abs(last.t - r.t) < 3 && Math.abs(last.b - r.b) < 3;
    if (sameLine && r.l <= last.r + 6) {
      last.r = Math.max(last.r, r.r);
      last.l = Math.min(last.l, r.l);
    } else if (!out.some((o) => r.l >= o.l - 1 && r.r <= o.r + 1 && r.t >= o.t - 1 && r.b <= o.b + 1)) {
      out.push({ ...r });
    }
  }
  return out;
}

function textInPage(range, pageDiv) {
  const r = document.createRange();
  r.selectNodeContents(pageDiv);
  if (range.compareBoundaryPoints(Range.START_TO_START, r) > 0) r.setStart(range.startContainer, range.startOffset);
  if (range.compareBoundaryPoints(Range.END_TO_END, r) < 0) r.setEnd(range.endContainer, range.endOffset);
  return r.toString().replace(/\s+/g, ' ').trim();
}

const round2 = (v) => Math.round(v * 100) / 100;

function validItem(h) {
  return h && typeof h.id === 'string' && Number.isInteger(h.page) && Array.isArray(h.rects)
    && h.rects.every((r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite));
}
