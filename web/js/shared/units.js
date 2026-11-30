// Ingredient lines: parse "2 כוסות קמח" / "1 1/2 cups flour" into {q, u, n} and format back.
import { normalize } from './text.js';

// display forms: [singular, plural]
export const UNITS = {
  cup:   { he: ['כוס', 'כוסות'], en: ['cup', 'cups'], alias: ['c'] },
  tbsp:  { he: ['כף', 'כפות'], en: ['tbsp', 'tbsp'], alias: ['tablespoon', 'tablespoons', 'tbs', 'tbl'] },
  tsp:   { he: ['כפית', 'כפיות'], en: ['tsp', 'tsp'], alias: ['teaspoon', 'teaspoons'] },
  g:     { he: ['גרם', 'גרם'], en: ['g', 'g'], alias: ['gr', 'gram', 'grams', 'ג', 'גר'] },
  kg:    { he: ['ק"ג', 'ק"ג'], en: ['kg', 'kg'], alias: ['kilo', 'kilogram', 'kilograms', 'קילו'] },
  ml:    { he: ['מ"ל', 'מ"ל'], en: ['ml', 'ml'], alias: ['milliliter', 'milliliters', 'millilitre'] },
  l:     { he: ['ליטר', 'ליטר'], en: ['l', 'l'], alias: ['liter', 'liters', 'litre', 'litres'] },
  oz:    { he: ['אונקיה', 'אונקיות'], en: ['oz', 'oz'], alias: ['ounce', 'ounces'] },
  lb:    { he: ['ליברה', 'ליברות'], en: ['lb', 'lb'], alias: ['lbs', 'pound', 'pounds'] },
  pinch: { he: ['קורט', 'קורט'], en: ['pinch', 'pinches'], alias: [] },
  clove: { he: ['שן', 'שיני'], en: ['clove', 'cloves'], alias: ['שיניים'] },
  can:   { he: ['קופסה', 'קופסאות'], en: ['can', 'cans'], alias: ['קופסת', 'פחית'] },
  bunch: { he: ['צרור', 'צרורות'], en: ['bunch', 'bunches'], alias: ['אגד'] },
  slice: { he: ['פרוסה', 'פרוסות'], en: ['slice', 'slices'], alias: [] },
};

const LOOKUP = new Map();
for (const [key, u] of Object.entries(UNITS)) {
  for (const f of [...u.he, ...u.en, ...u.alias]) LOOKUP.set(normalize(f), key);
}

const GLYPHS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
const WORDS = { 'חצי': 0.5, 'רבע': 0.25, 'שליש': 1 / 3, 'half': 0.5, 'quarter': 0.25, 'אחת': 1, 'אחד': 1, 'שתי': 2, 'שני': 2, 'שלוש': 3, 'שלושה': 3, 'ארבע': 4, 'one': 1, 'two': 2, 'three': 3 };

function readNumber(s) {
  // returns [value, rest] or null
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)\s*/);              // 1 1/2
  if (m) return [+m[1] + m[2] / m[3], s.slice(m[0].length)];
  m = s.match(/^(\d+)\/(\d+)\s*/);                          // 1/2
  if (m) return [m[1] / m[2], s.slice(m[0].length)];
  m = s.match(/^(\d+)?\s*([½¼¾⅓⅔⅛])\s*/);                   // 1½ / ½
  if (m) return [(+m[1] || 0) + GLYPHS[m[2]], s.slice(m[0].length)];
  m = s.match(/^(\d+(?:[.,]\d+)?)\s*/);                     // 2 / 2.5
  if (m) return [parseFloat(m[1].replace(',', '.')), s.slice(m[0].length)];
  const w = s.match(/^(\S+)\s+/);
  if (w && WORDS[normalize(w[1])] != null) return [WORDS[normalize(w[1])], s.slice(w[0].length)];
  return null;
}

/** "1-2 cups flour, sifted" -> { q:1, q2:2, u:'cup', n:'flour, sifted' } */
export function parseIngredientLine(line) {
  let s = String(line).trim().replace(/^[-•*]\s*/, '');
  const out = { q: null, u: null, n: s };
  const first = readNumber(s);
  if (!first) return out;
  out.q = round(first[0]);
  s = first[1];
  const range = s.match(/^[-–]\s*/);
  if (range) {
    const second = readNumber(s.slice(range[0].length));
    if (second) { out.q2 = round(second[0]); s = second[1]; }
  }
  const unitMatch = s.match(/^(\S+?)\.?(\s+|$)/);
  if (unitMatch) {
    const key = LOOKUP.get(normalize(unitMatch[1]));
    if (key) { out.u = key; s = s.slice(unitMatch[0].length); }
  }
  s = s.replace(/^(of|של)\s+/i, '');
  out.n = s.trim() || line.trim();
  return out;
}

const round = (x) => Math.round(x * 1000) / 1000;

const FRACTIONS = [[0, ''], [0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
export function formatQty(q) {
  if (q == null || Number.isNaN(q)) return '';
  if (q >= 20) return String(Math.round(q));
  if (q >= 10) return String(Math.round(q * 2) / 2).replace('.5', '½');
  const whole = Math.floor(q);
  const frac = q - whole;
  let best = FRACTIONS[0];
  for (const f of FRACTIONS) if (Math.abs(f[0] - frac) < Math.abs(best[0] - frac)) best = f;
  if (best[0] === 1) return String(whole + 1);
  if (!best[1]) return String(whole || (frac > 0 ? round(q) : 0));
  return (whole ? String(whole) : '') + best[1];
}

export function unitLabel(u, q, lang) {
  const d = UNITS[u];
  if (!d) return '';
  const forms = d[lang] || d.en;
  return q != null && q > 1 ? forms[1] : forms[0];
}

/** Item -> display string in lang, scaled by factor. */
export function formatItem(item, lang, factor = 1) {
  const name = pick(item.n, lang);
  if (item.q == null) return { qty: '', unit: '', name };
  const q = item.q * factor;
  const q2 = item.q2 != null ? item.q2 * factor : null;
  const qty = q2 != null ? `${formatQty(q)}–${formatQty(q2)}` : formatQty(q);
  return { qty, unit: unitLabel(item.u, q2 ?? q, lang), name };
}

/** Pick a localized string from {he, en} with fallback. */
export function pick(obj, lang) {
  if (obj == null) return '';
  if (typeof obj === 'string') return obj;
  return obj[lang] || obj.he || obj.en || Object.values(obj).find(Boolean) || '';
}
