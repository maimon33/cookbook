// Rule-based "smart search": turns natural language into filters with zero AI cost.
// Runs in the browser for every visitor, and is the last fallback of the AI engine.
//   "ארוחת ערב איטלקית מהירה בלי גבינה" -> course=dinner, cuisine=italian, maxTime=30, exclude cheese
import { tokenize, variants, normalize } from './text.js';
import { EMPTY_FILTERS } from './search.js';

const S = (a) => new Set(a.map(normalize));
const NEG = S(['בלי', 'ללא', 'without', 'no', 'except', 'minus', 'חוץ']);
const QUICK = S(['מהיר', 'מהירה', 'מהירות', 'מהירים', 'זריז', 'זריזה', 'quick', 'fast', 'speedy', 'weeknight']);
const EASY = S(['קל', 'קלה', 'קלות', 'פשוט', 'פשוטה', 'פשוטים', 'easy', 'simple', 'beginner']);
const MINUTE = S(['דקות', 'דק', 'דקה', 'minutes', 'minute', 'min', 'mins']);
const HOUR = S(['שעה', 'שעות', 'hour', 'hours', 'hr']);
const UNDER = S(['עד', 'under', 'within', 'פחות', 'less', 'max', 'מקסימום']);
const STOP = S(['של', 'עם', 'את', 'עבור', 'for', 'with', 'a', 'an', 'the', 'and', 'or', 'some', 'recipe', 'recipes', 'מתכון', 'מתכונים', 'משהו', 'something', 'i', 'want', 'רוצה', 'אני', 'me', 'show', 'תראה', 'לי', 'מה', 'what', 'to', 'cook', 'לבשל', 'make', 'להכין', 'ו', 'than', 'בבקשה', 'please', 'משהו', 'בא', 'לי', 'אפשר', 'idea', 'ideas', 'רעיון']);

/** Build phrase matchers from the taxonomy: [{dim, key, stems:[Set]}] */
function matchers(tax) {
  const out = [];
  for (const dim of ['cuisine', 'course', 'main', 'diet']) {
    for (const [key, it] of Object.entries(tax?.[dim]?.items || {})) {
      for (const label of [it.he, it.en, ...(it.syn || [])].filter(Boolean)) {
        const stems = tokenize(label).map((t) => new Set(variants(t).map((v) => v.term)));
        if (stems.length) out.push({ dim, key, stems });
      }
    }
  }
  return out.sort((a, b) => b.stems.length - a.stems.length); // longest phrase first
}

const cache = new WeakMap();

export function parseQueryRules(q, tax) {
  if (!cache.has(tax)) cache.set(tax, matchers(tax));
  const M = cache.get(tax);
  const toks = tokenize(q);
  const vs = toks.map((t) => new Set(variants(t).map((v) => v.term)));
  const used = new Array(toks.length).fill(false);
  const filters = EMPTY_FILTERS();
  const explain = [];

  const matchAt = (i) => {
    for (const m of M) {
      if (i + m.stems.length > toks.length) continue;
      if (m.stems.every((st, j) => !used[i + j] && [...st].some((s) => vs[i + j].has(s)))) return m;
    }
    return null;
  };

  for (let i = 0; i < toks.length; i++) {
    if (used[i]) continue;
    const t = toks[i];
    // multi-word facet phrases win first ("ללא גלוטן" is a diet, not a negation)
    const m0 = matchAt(i);
    if (m0 && m0.stems.length > 1) {
      if (!filters[m0.dim].includes(m0.key)) filters[m0.dim].push(m0.key);
      for (let j = 0; j < m0.stems.length; j++) used[i + j] = true;
      explain.push({ kind: 'facet', dim: m0.dim, key: m0.key });
      continue;
    }
    // negation: "בלי גבינה" / "without nuts"
    if (NEG.has(t) && i + 1 < toks.length) {
      used[i] = true;
      const m = matchAt(i + 1);
      if (m && m.dim === 'main') {
        filters.exclude.push(m.key);
        for (let j = 0; j < m.stems.length; j++) used[i + 1 + j] = true;
        explain.push({ kind: 'exclude', dim: 'main', key: m.key });
      } else if (!STOP.has(toks[i + 1])) {
        filters.excludeText.push(toks[i + 1]);
        used[i + 1] = true;
        explain.push({ kind: 'excludeText', text: toks[i + 1] });
      }
      continue;
    }
    // "עד 30 דקות" / "under 1 hour" / "30 min"
    const n = Number(t);
    if (Number.isFinite(n) && n > 0) {
      const unit = toks[i + 1];
      if (MINUTE.has(unit) || HOUR.has(unit)) {
        filters.maxTime = HOUR.has(unit) ? n * 60 : n;
        used[i] = used[i + 1] = true;
        if (i > 0 && UNDER.has(toks[i - 1])) used[i - 1] = true;
        explain.push({ kind: 'maxTime', value: filters.maxTime });
        continue;
      }
    }
    if (QUICK.has(t)) { filters.maxTime = filters.maxTime || 30; used[i] = true; explain.push({ kind: 'maxTime', value: filters.maxTime }); continue; }
    if (EASY.has(t)) { filters.effortMax = 1; used[i] = true; explain.push({ kind: 'effortMax', value: 1 }); continue; }
    const m = matchAt(i);
    if (m) {
      if (!filters[m.dim].includes(m.key)) filters[m.dim].push(m.key);
      for (let j = 0; j < m.stems.length; j++) used[i + j] = true;
      explain.push({ kind: 'facet', dim: m.dim, key: m.key });
    }
  }
  for (let i = 0; i < toks.length; i++) if (!used[i] && (STOP.has(toks[i]) || UNDER.has(toks[i]))) used[i] = true;
  const keywords = toks.filter((_, i) => !used[i]);
  return { keywords, filters, explain, engine: 'rules' };
}
