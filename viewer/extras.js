// Reading ruler, auto-scroll teleprompter, circadian warmth and time-left estimate.

// ---------- Reading ruler (L) ----------
export class ReadingRuler {
  constructor(container) {
    this.container = container;
    this.height = 64;
    this.y = null;
    this.el = document.createElement('div');
    this.el.id = 'ruler';
    this.el.hidden = true;
    this.el.innerHTML = '<div class="shade top"></div><div class="band"></div><div class="shade bottom"></div>';
    document.body.append(this.el);
    container.addEventListener('mousemove', (e) => {
      this.y = e.clientY;
      if (!this.el.hidden) this.#place();
    });
    container.addEventListener('wheel', (e) => {
      if (this.el.hidden || !e.altKey) return;
      e.preventDefault();
      this.height = Math.max(24, Math.min(260, this.height - Math.sign(e.deltaY) * 8));
      this.#place();
    }, { passive: false });
    window.addEventListener('resize', () => !this.el.hidden && this.#place());
  }

  get on() {
    return !this.el.hidden;
  }

  toggle(force) {
    this.el.hidden = !(force ?? this.el.hidden);
    if (!this.el.hidden) this.#place();
    return !this.el.hidden;
  }

  #place() {
    const c = this.container.getBoundingClientRect();
    const y = Math.min(c.bottom - this.height / 2, Math.max(c.top + this.height / 2, this.y ?? c.top + c.height / 3));
    const s = this.el.style;
    s.setProperty('--ruler-left', `${c.left}px`);
    s.setProperty('--ruler-top', `${c.top}px`);
    s.setProperty('--ruler-width', `${c.width}px`);
    s.setProperty('--ruler-height', `${c.height}px`);
    s.setProperty('--band-top', `${y - this.height / 2 - c.top}px`);
    s.setProperty('--band-h', `${this.height}px`);
  }
}

// ---------- Auto-scroll (A, with [ and ] for speed) ----------
export class AutoScroll {
  constructor(container, onChange) {
    this.container = container;
    this.onChange = onChange || (() => {});
    this.speed = 40; // CSS px per second
    this.running = false;
    this.#last = 0;
    container.addEventListener('mousedown', () => this.running && this.pause(true));
    container.addEventListener('mouseup', () => this.pausedByMouse && this.pause(false));
  }

  #last;
  #raf = 0;
  #acc = 0;
  pausedByMouse = false;

  toggle(force) {
    const on = force ?? !this.running;
    if (on === this.running) return on;
    this.running = on;
    cancelAnimationFrame(this.#raf);
    if (on) {
      this.#last = performance.now();
      this.#raf = requestAnimationFrame((t) => this.#tick(t));
    }
    this.onChange(this.running, this.speed);
    return on;
  }

  pause(p) {
    this.pausedByMouse = p;
  }

  faster(dir) {
    const steps = [10, 15, 20, 30, 40, 55, 75, 100, 140, 200, 300];
    let i = steps.findIndex((s) => s >= this.speed);
    if (i < 0) i = steps.length - 1;
    this.speed = steps[Math.max(0, Math.min(steps.length - 1, i + dir))];
    this.onChange(this.running, this.speed);
  }

  #tick(t) {
    if (!this.running) return;
    const dt = Math.min(0.1, (t - this.#last) / 1000);
    this.#last = t;
    if (!this.pausedByMouse && !document.hidden) {
      this.#acc += this.speed * dt;
      const whole = Math.trunc(this.#acc);
      if (whole) {
        const before = this.container.scrollTop;
        this.container.scrollTop += whole;
        this.#acc -= whole;
        if (this.container.scrollTop === before && whole > 0) return this.toggle(false); // reached the end
      }
    }
    this.#raf = requestAnimationFrame((n) => this.#tick(n));
  }
}

// ---------- Circadian warmth ----------
/** Warmth (0–100) for the local time: 0 by day, ramps up 18:00–21:00, full at night, fades 06:00–07:00. */
export function circadianWarmth(date = new Date(), max = 55) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 7 && h < 18) return 0;
  if (h >= 18 && h < 21) return Math.round(((h - 18) / 3) * max);
  if (h >= 6 && h < 7) return Math.round((7 - h) * max);
  return max;
}

// ---------- Time-left estimate ----------
export class ReadingPace {
  constructor() {
    this.reset();
    const touch = () => { this.lastInput = Date.now(); };
    ['wheel', 'keydown', 'mousemove', 'mousedown', 'touchstart'].forEach((ev) =>
      window.addEventListener(ev, touch, { passive: true }));
    setInterval(() => {
      if (!document.hidden && Date.now() - this.lastInput < 90_000 && this.visited.size) this.activeSec += 5;
    }, 5000);
  }

  reset() {
    this.visited = new Set();
    this.activeSec = 0;
    this.lastInput = Date.now();
  }

  visit(page) {
    this.visited.add(page);
  }

  /** Minutes left, or null until there's enough signal. */
  minutesLeft(current, total) {
    if (this.visited.size < 3 || this.activeSec < 45) return null;
    const perPage = this.activeSec / (this.visited.size - 1);
    return Math.max(0, Math.round((perPage * (total - current)) / 60));
  }
}
