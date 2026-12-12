// Color themes. In Smart mode PDF.js draws text in `fg` on `page` exactly.
// In Invert mode the canvas is fully inverted (white text on black), then tinted:
// a multiply layer turns white text into `fg`, and a screen layer lifts black to `page`.

export const THEMES = {
  classic:   { name: 'Classic',        page: '#1b1b1f', fg: '#d7d7db', bg: '#121214', classic: true },
  oled:      { name: 'OLED black',     page: '#000000', fg: '#e8e8e8', bg: '#000000', oled: true },
  midnight:  { name: 'Midnight blue',  page: '#0f1730', fg: '#c8d4ff', bg: '#0a0f20' },
  solarized: { name: 'Solarized dark', page: '#002b36', fg: '#a3b3b3', bg: '#00212b' },
  sepia:     { name: 'Sepia night',    page: '#231b12', fg: '#e8d5b5', bg: '#17110b' },
  dracula:   { name: 'Dracula',        page: '#282a36', fg: '#f8f8f2', bg: '#1e1f29' },
  matrix:    { name: 'Matrix',         page: '#000a02', fg: '#39ff6a', bg: '#000400' },
  amber:     { name: 'Amber terminal', page: '#0d0800', fg: '#ffb000', bg: '#080500' },
};

export function themeOf(id) {
  return THEMES[id] || THEMES.classic;
}

/** Colors PDF.js uses when drawing pages in Smart mode. */
export function pageColorsFor(id) {
  const t = themeOf(id);
  return { background: t.page, foreground: t.fg };
}

/** Sets the CSS variables the stylesheet uses for Invert tinting and page chrome. */
export function applyThemeCss(id) {
  const t = themeOf(id);
  const root = document.documentElement.style;
  root.setProperty('--bg', t.bg);
  root.setProperty('--page-dark', t.page);
  root.setProperty('--inv', t.classic ? '0.9' : '1');
  root.setProperty('--tint', t.classic || t.oled ? 'transparent' : t.fg);
  root.setProperty('--lift', t.classic || t.oled ? 'transparent' : t.page);
  document.body.dataset.theme = id;
}
