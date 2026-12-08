// Compass Loft glyphs — one hand-drawn set for every surface.
//
// Drawn on a 24-unit grid with a single 1.6 stroke, round terminals and
// open arrowheads cut at 45 degrees so they sit on the type baseline like a
// letter rather than a sticker. Text arrows (U+2197 and friends) are replaced
// with these because iOS renders several of them as colour emoji.
//
// Shared by React (icon.tsx), template-string scenes in shadow roots and CSS
// masks, so every surface draws exactly the same mark.

export const GLYPHS = {
  'arrow-up-right': '<path d="M6.25 17.75 17.25 6.75"/><path d="M9.75 6.75h7.5v7.5"/>',
  'arrow-right': '<path d="M4.25 12h15.25"/><path d="M13.25 5.75 19.5 12l-6.25 6.25"/>',
  'arrow-left': '<path d="M19.75 12H4.5"/><path d="M10.75 5.75 4.5 12l6.25 6.25"/>',
  'arrow-down': '<path d="M12 4.25V19.5"/><path d="M5.75 13.25 12 19.5l6.25-6.25"/>',
  'arrow-up': '<path d="M12 19.75V4.5"/><path d="M5.75 10.75 12 4.5l6.25 6.25"/>',
  'arrow-down-right': '<path d="M6.75 6.75 17.75 17.75"/><path d="M17.75 10.25v7.5h-7.5"/>',
  plus: '<path d="M12 4.5v15"/><path d="M4.5 12h15"/>',
  minus: '<path d="M4.5 12h15"/>',
  close: '<path d="M6.25 6.25 17.75 17.75"/><path d="M17.75 6.25 6.25 17.75"/>',
  check: '<path d="M4.5 12.75 9.5 17.5 19.5 6.75"/>',
  'chevron-down': '<path d="M6 9.25 12 15.25 18 9.25"/>',
  'chevron-right': '<path d="M9.25 6 15.25 12 9.25 18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M19 12h2.25M16.95 16.95l1.59 1.59M12 19v2.25M7.05 16.95l-1.59 1.59M5 12H2.75M7.05 7.05 5.46 5.46M12 5V2.75M16.95 7.05l1.59-1.59"/>',
  snowflake: '<path d="M12 3v18M19.79 7.5 4.21 16.5M19.79 16.5 4.21 7.5"/><path d="M13.48 6.08L12 4.6L10.52 6.08M17.87 10.33L18.41 8.3L16.38 7.76M16.38 16.24L18.41 15.7L17.87 13.67M10.52 17.92L12 19.4L13.48 17.92M6.13 13.67L5.59 15.7L7.62 16.24M7.62 7.76L5.59 8.3L6.13 10.33"/>',
  airflow: '<path d="M3.25 9.25h11a2.75 2.75 0 1 0-2.75-2.75"/><path d="M3.25 13.25h15a2.75 2.75 0 1 1-2.75 2.75"/><path d="M3.25 17.25h6.5"/>',
  'rotate-left': '<path d="M5.1 9.5a7.5 7.5 0 1 1 .62 6.6"/><path d="M4.75 4.75V9.75h5"/>',
  'rotate-right': '<path d="M18.9 9.5a7.5 7.5 0 1 0-.62 6.6"/><path d="M19.25 4.75V9.75h-5"/>',
  download: '<path d="M12 4.25v10.5"/><path d="M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
  undo: '<path d="M9.25 5.75 4.75 10.25l4.5 4.5"/><path d="M5.25 10.25h9.25a4.75 4.75 0 0 1 0 9.5H12"/>',
  warning: '<path d="M12 4.25 20.75 19.25H3.25Z"/><path d="M12 10v4"/><path d="M12 16.9v.1"/>',
  phone: '<path d="M8.2 3.75H5.75a1.5 1.5 0 0 0-1.5 1.6c.75 8.1 6.3 13.65 14.4 14.4a1.5 1.5 0 0 0 1.6-1.5v-2.45a1.5 1.5 0 0 0-1.1-1.45l-2.6-.75a1.5 1.5 0 0 0-1.55.45l-1 1.15a11.8 11.8 0 0 1-5.15-5.15l1.15-1a1.5 1.5 0 0 0 .45-1.55l-.75-2.6A1.5 1.5 0 0 0 8.2 3.75Z"/>',
  mail: '<rect x="3.5" y="5.75" width="17" height="12.5" rx="2"/><path d="m4.25 7.25 7.75 6 7.75-6"/>',
  'map-pin': '<path d="M12 20.75s6.75-6.05 6.75-11a6.75 6.75 0 1 0-13.5 0c0 4.95 6.75 11 6.75 11Z"/><circle cx="12" cy="9.75" r="2.25"/>',
  menu: '<path class="cl-icon-bar cl-icon-bar--a" d="M4.5 9h15"/><path class="cl-icon-bar cl-icon-bar--b" d="M4.5 15h15"/>',
  cube: '<path d="M12 3.5 19.5 7.75v8.5L12 20.5l-7.5-4.25v-8.5Z"/><path d="M4.5 7.75 12 12l7.5-4.25M12 12v8.5"/>',
  play: '<path d="M8 5.5v13l10-6.5Z"/>',
  // Solid marks.
  spark: '<path class="cl-icon-fill" d="M12 3c.62 5.06 3.94 8.38 9 9-5.06.62-8.38 3.94-9 9-.62-5.06-3.94-8.38-9-9 5.06-.62 8.38-3.94 9-9Z"/>',
  compass: '<path class="cl-icon-fill" d="M11.48 1.75 12.52 1.75 12.52 10.78 16.99 6.26 17.98 7.3 13.51 11.5 22.5 11.5 22.5 12.72 13.47 12.72 17.98 16.88 16.99 17.78 12.52 13.35 12.52 22.25 11.44 22.25 11.44 13.45 7.15 17.78 6.15 16.79 10.67 12.72 1.5 12.72 1.5 11.46 10.67 11.46 6.11 7.3 7.05 6.35 11.44 10.78Z"/>',
  dot: '<circle class="cl-icon-fill" cx="12" cy="12" r="3"/>',
};

const attributes = 'viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';

/** SVG markup for template-string scenes. */
export function glyph(name, className = '') {
  const body = GLYPHS[name];
  if (!body) throw new Error(`Unknown glyph: ${name}`);
  return `<svg class="cl-icon cl-icon--${name}${className ? ' ' + className : ''}" ${attributes}>${body}</svg>`;
}

/** A data URI for CSS masks, e.g. list markers drawn by a stylesheet. */
export function glyphMask(name, strokeWidth = 1.6) {
  const body = GLYPHS[name].replace(/class="cl-icon-fill"/g, 'fill="#000" stroke="none"');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// Scenes ported from desktop style every svg in a region (`.panel svg`,
// `svg{display:block}`); inside their shadow roots a glyph must win over those.
export const GLYPH_ISOLATION_CSS = 'svg.cl-icon.cl-icon{position:static;inset:auto;display:inline-block;width:1em;height:1em;max-width:none;margin:0;padding:0;flex:none;fill:none;stroke:currentColor;opacity:1;filter:none;transform-origin:center}svg.cl-icon.cl-icon .cl-icon-fill{fill:currentColor}';

// Shared rules for any document or shadow root that draws glyphs.
export const GLYPH_CSS = `
.cl-icon{display:inline-block;width:1em;height:1em;flex:none;vertical-align:-.14em;overflow:visible;stroke-width:var(--cl-icon-stroke,1.6);transition:transform .5s cubic-bezier(.2,.8,.2,1),opacity .3s}
.cl-icon .cl-icon-fill{fill:currentColor;stroke:none}
.cl-icon-bar{transform-box:fill-box;transform-origin:center;transition:transform .45s cubic-bezier(.2,.8,.2,1)}
:where(a,button,summary,label):is(:hover,:focus-visible) .cl-icon--arrow-up-right{transform:translate(.12em,-.12em)}
:where(a,button,summary,label):is(:hover,:focus-visible) .cl-icon--arrow-right{transform:translateX(.16em)}
:where(a,button,summary,label):is(:hover,:focus-visible) .cl-icon--arrow-left{transform:translateX(-.16em)}
:where(a,button,summary,label):is(:hover,:focus-visible) .cl-icon--arrow-down,:where(a,button):is(:hover,:focus-visible) .cl-icon--arrow-down-right{transform:translateY(.14em)}
:where(a,button,summary,label):is(:hover,:focus-visible) .cl-icon--arrow-up{transform:translateY(-.14em)}
:where(a,button,summary):active .cl-icon{transform:scale(.88);transition-duration:.12s}
details[open]>summary .cl-icon--plus{transform:rotate(135deg)}
details[open]>summary .cl-icon--chevron-down{transform:rotate(180deg)}
@media (prefers-reduced-motion:reduce){.cl-icon,.cl-icon-bar{transition:none}}
`;

// Text glyphs that served as icons in generated markup, mapped to drawings.
// Typographic arrows inside sentences ("baseline → attack") are left alone;
// only glyphs that stand on their own as a control's mark are replaced.
const TEXT_GLYPHS = {
  '↗': 'arrow-up-right', '↘': 'arrow-down-right', '→': 'arrow-right', '←': 'arrow-left',
  '↓': 'arrow-down', '↑': 'arrow-up', '＋': 'plus', '✓': 'check', '▸': 'chevron-right',
  '✳': 'compass', '☀': 'sun', '❄': 'snowflake', '≋': 'airflow', '↶': 'undo', '↺': 'rotate-left',
};
const GLYPH_CLASS = Object.keys(TEXT_GLYPHS).join('');
const wrapped = new RegExp(`(<(span|b|i|em|strong)(?:\\s[^>]*)?>)\\s*([${GLYPH_CLASS}])\\s*(</\\2>)`, 'g');
const trailing = new RegExp(`(\\S) ([${GLYPH_CLASS}])(</(?:a|button|summary|span|strong|label|small|p)>)`, 'g');
const leading = new RegExp(`(<(?:a|button)(?:\\s[^>]*)?>)([←↑]) `, 'g');

/** Swap standalone text glyphs in an HTML string for drawn glyphs. */
export function replaceTextGlyphs(html) {
  return html
    .replace(wrapped, (_, open, _tag, mark, close) => open + glyph(TEXT_GLYPHS[mark]) + close)
    .replace(trailing, (_, before, mark, close) => `${before} ${glyph(TEXT_GLYPHS[mark])}${close}`)
    .replace(leading, (_, open, mark) => `${open}${glyph(TEXT_GLYPHS[mark])} `)
    .replace(/(FIXED) ✓/g, (_, word) => `${word} ${glyph('check')}`);
}

/** Text label plus a drawn glyph, for scenes that rewrite a control's label. */
export function labelWithGlyph(label, name) {
  const safe = String(label).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  return `${safe} ${glyph(name)}`;
}
