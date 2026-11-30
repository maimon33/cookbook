// Hebrew-first text normalization + light stemming.
// Shared by the browser (search), the API (indexing, rules fallback) and tests.

const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const HEB_PREFIX = new Set(['ו', 'ה', 'ב', 'כ', 'ל', 'מ', 'ש']);
const HEB = /[א-ת]/;

/** Lowercase, strip niqqud / accents / geresh+quotes, unify final letters. */
export function normalize(s) {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/[֑-ׇ]/g, '')   // niqqud + cantillation
    .replace(/[̀-ͯ]/g, '')   // latin combining accents
    .toLowerCase()
    .replace(/[׳״'"`’‘]/g, '')
    .replace(/[ךםןףץ]/g, (c) => FINALS[c]);
}

export const isHebrew = (s) => HEB.test(s);

export function tokenize(s) {
  return normalize(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** Light suffix stemmer: plural / feminine endings (he) and plural s (en). */
export function stem(t) {
  if (isHebrew(t)) {
    if (t.length >= 4 && (t.endsWith('ימ') || t.endsWith('ות'))) return t.slice(0, -2);
    if (t.length >= 4 && (t.endsWith('ה') || t.endsWith('ת'))) return t.slice(0, -1);
    return t;
  }
  if (t.length > 4 && /(oes|shes|ches|xes)$/.test(t)) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith('ies')) return t.slice(0, -3) + 'y';
  if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

/**
 * All forms a token may take once Hebrew attached prefixes (ו ה ב כ ל מ ש)
 * are peeled off. Returns [{term, w}] with a weight for how confident the form is.
 */
export function variants(t) {
  const out = new Map();
  const add = (term, w) => { if (term && (!out.has(term) || out.get(term) < w)) out.set(term, w); };
  add(stem(t), 1);
  if (isHebrew(t)) {
    let cur = t;
    for (let i = 0; i < 2 && cur.length >= 4 && HEB_PREFIX.has(cur[0]); i++) {
      cur = cur.slice(1);
      add(stem(cur), 0.7 - i * 0.1);
    }
  }
  return [...out].map(([term, w]) => ({ term, w }));
}

/** Readable ASCII slug for ids/URLs; transliterates Hebrew. */
const TRANSLIT = {
  'א': 'a', 'ב': 'b', 'ג': 'g', 'ד': 'd', 'ה': 'h', 'ו': 'v', 'ז': 'z', 'ח': 'ch', 'ט': 't', 'י': 'y',
  'כ': 'k', 'ך': 'k', 'ל': 'l', 'מ': 'm', 'ם': 'm', 'נ': 'n', 'ן': 'n', 'ס': 's', 'ע': 'a', 'פ': 'p',
  'ף': 'f', 'צ': 'ts', 'ץ': 'ts', 'ק': 'k', 'ר': 'r', 'ש': 'sh', 'ת': 't',
};
export function slugify(s) {
  const base = String(s ?? '')
    .normalize('NFKD').replace(/[֑-ׇ̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[א-ת]/g, (c) => TRANSLIT[c] ?? '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'recipe';
}
