// Command palette (Ctrl+K): fuzzy search over commands, contents, highlights and pages.

export class Palette {
  #items = [];
  #sel = 0;

  constructor({ dialog, input, list, getItems }) {
    this.dialog = dialog;
    this.input = input;
    this.list = list;
    this.getItems = getItems;

    input.addEventListener('input', () => this.#refresh());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); this.#move(1); }
      else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) { e.preventDefault(); this.#move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); this.#run(this.#sel); }
    });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });
  }

  open(prefill = '') {
    this.input.value = prefill;
    this.dialog.showModal();
    this.input.focus();
    this.#refresh();
  }

  #refresh() {
    const q = this.input.value.trim();
    const all = this.getItems(q);
    const scored = q
      ? all.map((it) => ({ it, s: score(it, q) }))
        .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.it)
      : all.filter((it) => !it.hideWhenEmpty);
    this.#items = scored.slice(0, 60);
    this.#sel = 0;
    this.#render();
  }

  #render() {
    const q = this.input.value.trim();
    let lastGroup = null;
    const rows = [];
    this.#items.forEach((it, i) => {
      if (it.group !== lastGroup) {
        lastGroup = it.group;
        const g = document.createElement('li');
        g.className = 'pgroup';
        g.textContent = it.group;
        rows.push(g);
      }
      const li = document.createElement('li');
      li.className = 'pitem' + (i === this.#sel ? ' sel' : '');
      li.setAttribute('role', 'option');
      li.dataset.i = String(i);
      const label = document.createElement('span');
      label.className = 'plabel';
      label.append(...markMatches(it.label, q));
      li.append(label);
      if (it.hint) {
        const h = document.createElement('kbd');
        h.textContent = it.hint;
        li.append(h);
      }
      li.addEventListener('mousemove', () => {
        if (this.#sel !== i) { this.#sel = i; this.#highlight(); }
      });
      li.addEventListener('click', () => this.#run(i));
      rows.push(li);
    });
    if (!this.#items.length) {
      const li = document.createElement('li');
      li.className = 'pempty';
      li.textContent = 'No matches';
      rows.push(li);
    }
    this.list.replaceChildren(...rows);
  }

  #highlight() {
    this.list.querySelectorAll('.pitem').forEach((li) => li.classList.toggle('sel', Number(li.dataset.i) === this.#sel));
    this.list.querySelector('.pitem.sel')?.scrollIntoView({ block: 'nearest' });
  }

  #move(d) {
    if (!this.#items.length) return;
    this.#sel = (this.#sel + d + this.#items.length) % this.#items.length;
    this.#highlight();
  }

  #run(i) {
    const it = this.#items[i];
    if (!it) return;
    this.dialog.close();
    setTimeout(() => it.run(), 0);
  }
}

function score(it, q) {
  if (it.pin === 'top') return 1e6;
  if (it.pin === 'bottom') return 0.5; // always listed, always last
  const f = fuzzy(q, it.label);
  return f > 0 ? Math.max(1, f + (it.boost || 0)) : 0;
}

/** Subsequence fuzzy score: higher is better, 0 = no match. */
export function fuzzy(q, text) {
  const s = text.toLowerCase();
  const n = q.toLowerCase();
  if (s.includes(n)) return 1000 - s.indexOf(n) + (s.startsWith(n) ? 200 : 0);
  let score = 0, si = 0, run = 0;
  for (const ch of n) {
    const found = s.indexOf(ch, si);
    if (found < 0 || (si > 0 && found - si > 12)) return 0;
    run = found === si ? run + 1 : 0;
    score += 10 + run * 5 + (found === 0 || s[found - 1] === ' ' ? 15 : 0);
    si = found + 1;
  }
  return score;
}

function markMatches(text, q) {
  if (!q) return [text];
  const s = text.toLowerCase();
  const n = q.toLowerCase();
  const at = s.indexOf(n);
  if (at >= 0) {
    const m = document.createElement('mark');
    m.textContent = text.slice(at, at + n.length);
    return [text.slice(0, at), m, text.slice(at + n.length)];
  }
  return [text];
}
