// Read Aloud: speaks the document sentence by sentence with the browser's speech
// engine, outlining the sentence being read and scrolling to follow it.
// Privacy: by default only voices that run on this device are offered. Edge's
// "Online (Natural)" voices send text to Microsoft, so they're opt-in and labelled.

import { overlayFor, pdfRectToCss } from './highlights.js';

const MAX_CHUNK = 260;

export class ReadAloud {
  #doc = null;
  #queue = [];      // sentences of the current page: { text, boxes: [pdfRect] }
  #idx = 0;
  #page = 1;
  #active = false;
  #paused = false;
  #token = 0;
  #textCache = new Map();

  constructor({ viewer, ui, onState }) {
    this.viewer = viewer;
    this.ui = ui; // { bar, playBtn, prevBtn, nextBtn, stopBtn, rate, voice, online, status }
    this.onState = onState || (() => {});
    this.rate = 1;
    this.allowOnline = false;
    this.voiceURI = null;

    speechSynthesis.addEventListener?.('voiceschanged', () => this.#fillVoices());
    this.#fillVoices();

    ui.playBtn.addEventListener('click', () => this.togglePause());
    ui.stopBtn.addEventListener('click', () => this.stop());
    ui.nextBtn.addEventListener('click', () => this.skip(1));
    ui.prevBtn.addEventListener('click', () => this.skip(-1));
    ui.rate.addEventListener('change', () => {
      this.rate = Number(ui.rate.value);
      this.#restartSentence();
    });
    ui.voice.addEventListener('change', () => {
      this.voiceURI = ui.voice.value;
      this.#restartSentence();
    });
    ui.online.addEventListener('change', () => {
      this.allowOnline = ui.online.checked;
      this.#fillVoices();
      this.#restartSentence();
    });
  }

  get active() {
    return this.#active;
  }

  setDocument(doc) {
    this.stop();
    this.#doc = doc;
    this.#textCache.clear();
  }

  async start(page = this.viewer.currentPageNumber, startAtText = null) {
    if (!this.#doc) return;
    if (!('speechSynthesis' in window)) {
      this.ui.status.textContent = 'Speech is not available in this browser.';
      return;
    }
    this.stop(false);
    this.#active = true;
    this.#paused = false;
    this.ui.bar.hidden = false;
    this.onState(true);
    await this.#loadPage(page);
    if (startAtText) {
      const needle = startAtText.slice(0, 40).toLowerCase();
      const i = this.#queue.findIndex((s) => s.text.toLowerCase().includes(needle));
      if (i >= 0) this.#idx = i;
    }
    this.#speak();
  }

  togglePause() {
    if (!this.#active) return this.start();
    if (this.#paused) {
      this.#paused = false;
      this.#speak();
    } else {
      this.#paused = true;
      this.#token++;
      speechSynthesis.cancel();
    }
    this.#syncButtons();
  }

  skip(delta) {
    if (!this.#active) return;
    this.#idx = Math.max(0, this.#idx + delta);
    this.#paused = false;
    this.#speak();
  }

  stop(hide = true) {
    this.#token++;
    this.#active = false;
    this.#paused = false;
    try { speechSynthesis.cancel(); } catch { /* ignore */ }
    document.querySelectorAll('.pdOverlay .tts').forEach((x) => x.remove());
    if (hide) {
      this.ui.bar.hidden = true;
      this.onState(false);
    }
  }

  /** Re-draw the current sentence outline (after zoom/rotate re-render). */
  redraw() {
    if (this.#active && this.#queue[this.#idx]) this.#outline(this.#queue[this.#idx], false);
  }

  #restartSentence() {
    if (this.#active && !this.#paused) this.#speak();
  }

  async #speak() {
    const token = ++this.#token;
    speechSynthesis.cancel();
    this.#syncButtons();

    // Advance across pages as needed.
    while (this.#idx >= this.#queue.length) {
      if (this.#page >= this.#doc.numPages) {
        this.ui.status.textContent = 'Finished';
        return this.stop();
      }
      await this.#loadPage(this.#page + 1);
      if (token !== this.#token) return;
    }

    const s = this.#queue[this.#idx];
    this.#outline(s, true);
    this.ui.status.textContent = `Page ${this.#page} · ${this.#idx + 1}/${this.#queue.length}`;

    const u = new SpeechSynthesisUtterance(s.text);
    u.rate = this.rate;
    const voice = this.#voices().find((v) => v.voiceURI === this.voiceURI);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.onend = () => {
      if (token !== this.#token || this.#paused) return;
      this.#idx++;
      this.#speak();
    };
    u.onerror = (e) => {
      if (token !== this.#token || e.error === 'interrupted' || e.error === 'canceled') return;
      this.ui.status.textContent = `Speech error: ${e.error}`;
    };
    speechSynthesis.speak(u);
  }

  async #loadPage(n) {
    this.#page = n;
    this.#idx = 0;
    this.#queue = await this.#sentences(n);
  }

  async #sentences(n) {
    if (this.#textCache.has(n)) return this.#textCache.get(n);
    const page = await this.#doc.getPage(n);
    const { items } = await page.getTextContent();

    // Build one string, remembering which item each character came from.
    let full = '';
    const owner = [];
    items.forEach((it, i) => {
      if (typeof it.str !== 'string') return;
      const piece = it.str + (it.hasEOL ? ' ' : '');
      full += piece;
      for (let k = 0; k < piece.length; k++) owner.push(i);
    });

    const out = [];
    const seg = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'sentence' }) : null;
    const parts = seg ? [...seg.segment(full)].map((p) => ({ start: p.index, text: p.segment }))
      : splitNaive(full);
    for (const p of parts) {
      for (const c of chunks(p.text, p.start)) {
        const text = c.text.replace(/\s+/g, ' ').trim();
        if (!/[\p{L}\p{N}]/u.test(text)) continue;
        const idx = new Set(owner.slice(c.start, c.start + c.text.length));
        const boxes = [...idx].map((i) => itemRect(items[i])).filter(Boolean);
        out.push({ text, boxes });
      }
    }
    this.#textCache.set(n, out);
    return out;
  }

  #outline(sentence, scroll) {
    document.querySelectorAll('.pdOverlay .tts').forEach((x) => x.remove());
    const layer = overlayFor(this.viewer, this.#page);
    if (!layer) {
      if (scroll) this.viewer.currentPageNumber = this.#page;
      return;
    }
    let first = null;
    for (const r of sentence.boxes) {
      const b = pdfRectToCss(layer.viewport, r);
      const d = document.createElement('div');
      d.className = 'tts';
      d.style.left = `${b.left - 2}px`;
      d.style.top = `${b.top - 1}px`;
      d.style.width = `${b.width + 4}px`;
      d.style.height = `${b.height + 2}px`;
      layer.el.append(d);
      first ??= d;
    }
    if (scroll && first) {
      const c = this.viewer.container.getBoundingClientRect();
      const r = first.getBoundingClientRect();
      if (r.top < c.top + 40 || r.bottom > c.bottom - 80) {
        this.viewer.container.scrollBy({ top: r.top - c.top - c.height * 0.3, behavior: 'smooth' });
      }
    } else if (scroll) {
      this.viewer.currentPageNumber = this.#page;
    }
  }

  #voices() {
    return speechSynthesis.getVoices().filter((v) => this.allowOnline || v.localService);
  }

  #fillVoices() {
    const sel = this.ui.voice;
    const voices = this.#voices();
    const lang = (navigator.language || 'en').slice(0, 2);
    voices.sort((a, b) => (b.lang.startsWith(lang) - a.lang.startsWith(lang)) || a.name.localeCompare(b.name));
    sel.replaceChildren(...voices.map((v) => {
      const o = document.createElement('option');
      o.value = v.voiceURI;
      o.textContent = `${v.name}${v.localService ? '' : ' (online)'}`;
      return o;
    }));
    if (!voices.length) {
      const o = document.createElement('option');
      o.textContent = this.allowOnline ? 'No voices found' : 'No on-device voices — allow online?';
      o.value = '';
      sel.append(o);
    }
    if (!voices.some((v) => v.voiceURI === this.voiceURI)) this.voiceURI = voices[0]?.voiceURI || null;
    if (this.voiceURI) sel.value = this.voiceURI;
  }

  #syncButtons() {
    this.ui.playBtn.textContent = this.#paused ? '▶' : '❚❚';
    this.ui.playBtn.title = this.#paused ? 'Resume (R)' : 'Pause (R)';
  }
}

function itemRect(it) {
  if (!it?.transform || !it.str?.trim()) return null;
  const [a, b, c, d, e, f] = it.transform;
  const h = it.height || Math.hypot(c, d) || Math.hypot(a, b);
  const w = it.width || 0;
  if (!w || !h) return null;
  return [e, f - h * 0.22, e + w, f + h * 0.9];
}

function* chunks(text, start) {
  if (text.length <= MAX_CHUNK) {
    yield { text, start };
    return;
  }
  let pos = 0;
  while (pos < text.length) {
    let end = Math.min(text.length, pos + MAX_CHUNK);
    if (end < text.length) {
      const cut = Math.max(text.lastIndexOf(', ', end), text.lastIndexOf('; ', end), text.lastIndexOf(' ', end));
      if (cut > pos + 40) end = cut + 1;
    }
    yield { text: text.slice(pos, end), start: start + pos };
    pos = end;
  }
}

function splitNaive(full) {
  const out = [];
  const re = /[^.!?]+[.!?]*\s*/g;
  let m;
  while ((m = re.exec(full))) out.push({ start: m.index, text: m[0] });
  return out;
}
