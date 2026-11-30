// Recipe schema: validation/normalization and projection into the compact search index.
import { slugify } from './text.js';
import { parseIngredientLine } from './units.js';

export const LANGS = ['he', 'en'];

/*
Recipe (data/recipes/<id>.json)
{
  id: "shakshuka",                       // ascii slug, also the URL (#r-shakshuka)
  lang: "he",                            // original language
  title:   { he, en },  summary: { he, en },
  cuisine: "israeli", course: "breakfast", main: ["eggs","tomato"], diet: ["vegetarian"],
  effort: 1 | 2 | 3,  time: { prep, cook, total } (minutes),  servings: 4,
  tags: { he: [], en: [] },
  ingredients: [ { title?: {he,en}, items: [ { q?, q2?, u?, n: {he,en} } ] } ],
  steps: [ { text: {he,en}, timer?: seconds, uses?: [flat ingredient index], image? } ],
  score: 0..5, image?: "images/x.svg" | data-uri, bg?: background image, credits?: [{ name, url }] (stock photographers), source?: { url, name },
  createdAt, updatedAt, author
}
*/

const str = (v, max = 4000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
function i18n(v, max) {
  if (typeof v === 'string') return v.trim() ? { he: str(v, max) } : {};
  const out = {};
  if (v && typeof v === 'object') for (const l of LANGS) if (str(v[l], max)) out[l] = str(v[l], max);
  return out;
}
const keys = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((k) => slugify(k)).filter(Boolean).slice(0, 12);

export function normalizeRecipe(input, { now = new Date().toISOString() } = {}) {
  const r = input || {};
  const errors = [];
  const title = i18n(r.title, 200);
  if (!title.he && !title.en) errors.push('title is required');
  const id = r.id ? slugify(r.id) : slugify(title.en || title.he);

  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : []).map((sec) => ({
    ...(sec.title && Object.keys(i18n(sec.title, 120)).length ? { title: i18n(sec.title, 120) } : {}),
    items: (Array.isArray(sec.items) ? sec.items : []).map((it) => {
      if (typeof it === 'string') {
        const p = parseIngredientLine(it);
        return clean({ q: p.q, q2: p.q2, u: p.u, n: { he: p.n } });
      }
      return clean({ q: num(it.q, 0, 100000), q2: num(it.q2, 0, 100000), u: it.u ? String(it.u) : null, n: i18n(it.n, 300) });
    }).filter((it) => Object.keys(it.n).length),
  })).filter((s) => s.items.length);

  const steps = (Array.isArray(r.steps) ? r.steps : []).map((s) => {
    const st = typeof s === 'string' ? { text: { he: s } } : s;
    return clean({
      text: i18n(st.text, 2000),
      timer: num(st.timer, 0, 86400) || null,
      uses: Array.isArray(st.uses) ? st.uses.map(Number).filter(Number.isInteger).slice(0, 30) : null,
      image: str(st.image, 2000) || null,
    });
  }).filter((s) => Object.keys(s.text).length);

  const prep = num(r.time?.prep, 0, 10000);
  const cook = num(r.time?.cook, 0, 10000);
  let total = num(r.time?.total, 0, 100000);
  if (total == null && (prep != null || cook != null)) total = (prep || 0) + (cook || 0);

  const recipe = clean({
    id,
    lang: LANGS.includes(r.lang) ? r.lang : (title.he ? 'he' : 'en'),
    title,
    summary: i18n(r.summary, 1000),
    cuisine: r.cuisine ? slugify(r.cuisine) : null,
    course: r.course ? slugify(r.course) : null,
    main: keys(r.main),
    diet: keys(r.diet),
    effort: num(r.effort, 1, 3) ? Math.round(num(r.effort, 1, 3)) : 2,
    time: clean({ prep, cook, total }),
    servings: num(r.servings, 1, 200) ? Math.round(num(r.servings, 1, 200)) : 4,
    tags: { he: (r.tags?.he || []).map((t) => str(t, 40)).filter(Boolean).slice(0, 20), en: (r.tags?.en || []).map((t) => str(t, 40)).filter(Boolean).slice(0, 20) },
    ingredients,
    steps,
    score: num(r.score, 0, 5) ?? 0,
    image: str(r.image, 2_000_000) || null,
    bg: str(r.bg, 2000) || null,
    credits: Array.isArray(r.credits) && r.credits.length ? r.credits.slice(0, 20).map((c) => ({ name: str(c?.name, 200), url: /^https:\/\//.test(c?.url || '') ? str(c.url, 1000) : null })).filter((c) => c.name) : null,
    source: r.source?.url || r.source?.name ? clean({ url: /^https?:\/\//.test(r.source?.url || '') ? str(r.source.url, 1000) : null, name: str(r.source?.name, 200) || null }) : null,
    createdAt: str(r.createdAt) || now,
    updatedAt: now,
    author: str(r.author, 200) || null,
  });
  if (!ingredients.length) errors.push('at least one ingredient is required');
  if (!steps.length) errors.push('at least one step is required');
  return { recipe, errors };
}

function clean(o) {
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (v == null || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length && k !== 'n' && k !== 'text' && k !== 'title' && k !== 'summary')) delete o[k];
  }
  return o;
}

export function flatIngredients(recipe) {
  return (recipe.ingredients || []).flatMap((s) => s.items);
}

export function languagesOf(recipe) {
  return LANGS.filter((l) => recipe.title?.[l] && recipe.steps?.every((s) => s.text?.[l]));
}

/** Compact projection used by the client-side search index (data/index.json). */
export function toIndexEntry(r) {
  const names = (l) => flatIngredients(r).map((i) => i.n?.[l]).filter(Boolean);
  return {
    id: r.id,
    t: r.title,
    s: { he: (r.summary?.he || '').slice(0, 160), en: (r.summary?.en || '').slice(0, 160) },
    c: r.cuisine || null,
    co: r.course || null,
    m: r.main || [],
    d: r.diet || [],
    e: r.effort || 2,
    tm: r.time?.total ?? null,
    sv: r.servings,
    sc: r.score || 0,
    k: { he: [...(r.tags?.he || []), ...names('he')], en: [...(r.tags?.en || []), ...names('en')] },
    l: languagesOf(r),
    img: r.image && !r.image.startsWith('data:') ? r.image : (r.image ? 'inline' : null),
    u: r.updatedAt,
  };
}

export function buildIndex(recipes, meta = {}) {
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    ...meta,
    recipes: recipes.map(toIndexEntry).sort((a, b) => (b.u || '').localeCompare(a.u || '')),
  };
}
