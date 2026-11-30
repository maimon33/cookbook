// Generative covers: every recipe gets a painted "market sign" with its name until it has a real image.
import { esc } from './ui.js';

const PALETTES = {
  israeli: ['#9b2242', '#eef0e8', '#1d2b26'], 'middle-eastern': ['#b5762a', '#f6ead4', '#3a2a17'], moroccan: ['#9c2f2a', '#f3d9b1', '#2f3b2a'],
  yemenite: ['#a8612b', '#f2e3c6', '#2b2219'], ashkenazi: ['#3f5a7a', '#efe7d6', '#1d2733'], italian: ['#4f6b32', '#f4ecdf', '#b5321f'],
  french: ['#2f4a6b', '#f2ece2', '#8a2a3a'], indian: ['#d08a1f', '#f8ecd2', '#5a2412'], thai: ['#2f7356', '#eef0dd', '#c23a2b'],
  japanese: ['#1d2b26', '#f2ede4', '#9b2242'], mexican: ['#2e7d6b', '#f7e6c9', '#d0522a'], _: ['#5e7a3a', '#eef0e8', '#1d2b26'],
};
const MAX_LINE = 8, MAX_LINES = 3, LINE = 0.92, GLYPH = 0.72;

function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function wrap(title) {
  const lines = [];
  for (const word of String(title || '?').trim().split(/\s+/)) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + 1 + word.length <= MAX_LINE) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  if (lines.length > MAX_LINES) { lines.length = MAX_LINES; lines[MAX_LINES - 1] += '…'; }
  return lines;
}

export function coverSvg(entry, title, { className = 'cover' } = {}) {
  const [accent, light, ink] = PALETTES[entry.c] || PALETTES._;
  const [bg, fg] = [[accent, light], [light, accent], [ink, light]][hash(entry.id) % 3];
  const lines = wrap(title);
  const longest = Math.max(...lines.map((l) => [...l].length));
  const size = Math.min(150, 320 / (longest * GLYPH), 200 / (lines.length * LINE));
  const top = 150 - (lines.length * size * LINE) / 2 + size * 0.78;
  const rtl = /[\u0590-\u05FF]/.test(title || '');
  const tspans = lines.map((l, i) => `<tspan x="${rtl ? 360 : 40}" y="${(top + i * size * LINE).toFixed(1)}">${esc(l)}</tspan>`).join('');
  return `<svg class="${className}" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(title)}" xmlns="http://www.w3.org/2000/svg">
<rect width="400" height="300" fill="${bg}"/>
<text direction="${rtl ? 'rtl' : 'ltr'}" text-anchor="start" font-family="'Karantina', 'Assistant', sans-serif" font-weight="700" font-size="${size.toFixed(1)}" fill="${fg}">${tspans}</text>
</svg>`;
}

/** Real image if the recipe has one, else the generated print. */
export function coverFor(entry, title, recipeImage, dataBase) {
  const img = recipeImage || (entry.img && entry.img !== 'inline' ? entry.img : null);
  if (img) {
    const src = img.startsWith('data:') || /^https:\/\//.test(img) ? img : `${dataBase}/${img}`;
    return `<img class="cover" src="${esc(src)}" alt="${esc(title)}" loading="lazy" decoding="async">`;
  }
  return coverSvg(entry, title);
}
