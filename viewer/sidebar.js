// Sidebar: table of contents (PDF outline) + lazily rendered page thumbnails.

const THUMB_CSS_WIDTH = 150;

export class Sidebar {
  #gen = 0;
  #doc = null;

  constructor({ root, viewer, linkService, eventBus, getPageColors }) {
    this.root = root;
    this.viewer = viewer;
    this.linkService = linkService;
    this.getPageColors = getPageColors;
    this.outlineEl = root.querySelector('#outlineView');
    this.thumbsEl = root.querySelector('#thumbView');
    this.views = { outline: this.outlineEl, thumbs: this.thumbsEl, notes: root.querySelector('#notesView') };
    this.flatOutline = [];
    this.tab = 'outline';
    this.tabBtns = [...root.querySelectorAll('[data-tab]')];
    for (const b of this.tabBtns) b.addEventListener('click', () => this.showTab(b.dataset.tab));

    this.observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && this.#renderThumb(e.target)),
      { root: this.thumbsEl, rootMargin: '400px 0px' },
    );
    eventBus.on('pagechanging', ({ pageNumber }) => this.#highlight(pageNumber));
  }

  get isOpen() {
    return document.body.classList.contains('sidebar-open');
  }

  toggle(force) {
    const on = force ?? !this.isOpen;
    document.body.classList.toggle('sidebar-open', on);
    document.getElementById('sidebarBtn')?.setAttribute('aria-pressed', String(on));
    if (on) this.#highlight(this.viewer.currentPageNumber, true);
    return on;
  }

  showTab(name) {
    this.tab = name;
    for (const b of this.tabBtns) b.setAttribute('aria-selected', String(b.dataset.tab === name));
    for (const [k, el] of Object.entries(this.views)) if (el) el.hidden = k !== name;
    if (name === 'thumbs') this.#highlight(this.viewer.currentPageNumber, true);
  }

  async setDocument(doc) {
    const gen = ++this.#gen;
    this.#doc = doc;
    this.observer.disconnect();
    this.outlineEl.replaceChildren();
    this.thumbsEl.replaceChildren();
    this.flatOutline = [];
    if (!doc) return;

    const first = await doc.getPage(1);
    const vp = first.getViewport({ scale: 1 });
    const labels = await doc.getPageLabels().catch(() => null);
    if (gen !== this.#gen) return;

    const frag = document.createDocumentFragment();
    for (let i = 1; i <= doc.numPages; i++) {
      const label = labels?.[i - 1] || String(i);
      const btn = document.createElement('button');
      btn.className = 'thumb';
      btn.dataset.page = String(i);
      btn.title = `Page ${label}`;
      const box = document.createElement('div');
      box.className = 'thumbBox';
      box.style.aspectRatio = `${vp.width} / ${vp.height}`;
      const cap = document.createElement('span');
      cap.textContent = label;
      btn.append(box, cap);
      btn.addEventListener('click', () => {
        this.viewer.currentPageNumber = i;
      });
      frag.append(btn);
      this.observer.observe(btn);
    }
    this.thumbsEl.append(frag);

    const outline = await doc.getOutline().catch(() => null);
    if (gen !== this.#gen) return;
    if (outline?.length) {
      this.outlineEl.append(this.#buildOutline(outline, 0));
      if (this.tab !== 'notes') this.showTab('outline');
    } else {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = 'This PDF has no table of contents.';
      this.outlineEl.append(p);
      if (this.tab !== 'notes') this.showTab('thumbs');
    }
    this.#highlight(this.viewer.currentPageNumber || 1);
  }

  /** Re-draw thumbnails (e.g. after switching to/from Smart mode). */
  rerenderThumbs() {
    ++this.#gen;
    for (const el of this.thumbsEl.querySelectorAll('.thumb')) {
      delete el.dataset.rendered;
      el.querySelector('.thumbBox').replaceChildren();
      this.observer.unobserve(el);
      this.observer.observe(el);
    }
  }

  #buildOutline(items, depth) {
    const ul = document.createElement('ul');
    for (const it of items) {
      const li = document.createElement('li');
      if (depth === 0 && items.length <= 12) li.classList.add('expanded');
      const row = document.createElement('div');
      row.className = 'row';

      if (it.items?.length) {
        const tw = document.createElement('button');
        tw.className = 'twisty';
        tw.textContent = '▸';
        tw.setAttribute('aria-label', 'Expand');
        tw.addEventListener('click', () => li.classList.toggle('expanded'));
        row.append(tw);
      } else {
        row.append(Object.assign(document.createElement('span'), { className: 'twisty' }));
      }

      const link = document.createElement('button');
      link.className = 'olink';
      link.textContent = (it.title || '').trim() || '(untitled)';
      link.title = link.textContent;
      if (it.bold) link.classList.add('bold');
      if (it.italic) link.classList.add('italic');
      link.addEventListener('click', () => this.#go(it));
      this.flatOutline.push({ title: link.textContent, depth, go: () => this.#go(it) });
      row.append(link);
      li.append(row);

      if (it.items?.length) li.append(this.#buildOutline(it.items, depth + 1));
      ul.append(li);
    }
    return ul;
  }

  #go(item) {
    if (item.dest) {
      this.linkService.goToDestination(item.dest);
      return;
    }
    if (item.url) {
      try {
        const u = new URL(item.url);
        if (u.protocol === 'https:' || u.protocol === 'http:') window.open(u.href, '_blank', 'noopener,noreferrer');
      } catch { /* ignore malformed */ }
    }
  }

  async #renderThumb(el) {
    if (el.dataset.rendered) return;
    el.dataset.rendered = '1';
    this.observer.unobserve(el);
    const gen = this.#gen;
    try {
      const page = await this.#doc.getPage(Number(el.dataset.page));
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (THUMB_CSS_WIDTH * devicePixelRatio) / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({
        canvasContext: canvas.getContext('2d'),
        viewport,
        pageColors: this.getPageColors(),
      }).promise;
      if (gen !== this.#gen) return;
      el.querySelector('.thumbBox').replaceChildren(canvas);
    } catch {
      if (gen === this.#gen) delete el.dataset.rendered;
    }
  }

  #highlight(n, scroll = false) {
    this.thumbsEl.querySelector('.thumb.current')?.classList.remove('current');
    const el = this.thumbsEl.querySelector(`.thumb[data-page="${n}"]`);
    if (!el) return;
    el.classList.add('current');
    if ((scroll || this.isOpen) && !this.thumbsEl.hidden) el.scrollIntoView({ block: 'nearest' });
  }
}
