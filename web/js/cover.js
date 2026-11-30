// Generative covers: every recipe gets a painted "market sign" with its name until it has a real image.
import { esc } from './ui.js';

const PALETTES = {
  israeli: ['#b4472a', '#faf5ec', '#2b211b'], 'middle-eastern': ['#b5762a', '#f6ead4', '#3a2a17'], moroccan: ['#9c2f2a', '#f3d9b1', '#2f3b2a'],
  yemenite: ['#a8612b', '#f2e3c6', '#2b2219'], ashkenazi: ['#3f5a7a', '#efe7d6', '#1d2733'], italian: ['#4f6b32', '#f4ecdf', '#b5321f'],
  french: ['#2f4a6b', '#f2ece2', '#8a2a3a'], indian: ['#d08a1f', '#f8ecd2', '#5a2412'], thai: ['#2f7356', '#eef0dd', '#c23a2b'],
  japanese: ['#1d2b26', '#f2ede4', '#9b2242'], mexican: ['#2e7d6b', '#f7e6c9', '#d0522a'], _: ['#5f7233', '#faf5ec', '#2b211b'],
};
const LONG = 16;

function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function coverSvg(entry, title, { className = 'cover' } = {}) {
  const [accent, light, ink] = PALETTES[entry.c] || PALETTES._;
  const [bg, fg] = [[accent, light], [light, accent], [ink, light]][hash(entry.id) % 3];
  const text = String(title || '?').trim();
  const rtl = /[\u0590-\u05FF]/.test(text);
  return `<div class="${className} sign${text.length > LONG ? ' long' : ''}" style="--bg:${bg};--fg:${fg}" dir="${rtl ? 'rtl' : 'ltr'}" role="img" aria-label="${esc(text)}"><span class="sign-t" aria-hidden="true">${esc(text)}</span></div>`;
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
