#!/usr/bin/env node
// Import https://tweizer1983.github.io/moms-recipes/ (a React app whose recipes are a literal array in its JS bundle)
// into data/recipes/*.json, add a credited collection, then rebuild data/index.json. No AI: enrich later from the admin page.
// Usage: node scripts/import-moms.mjs [--force]
import { readFile, writeFile, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { normalizeRecipe } from '../web/js/shared/recipe.js';
import { buildLocalIndex } from './build-index.mjs';

const SITE = 'https://tweizer1983.github.io/moms-recipes/';
const SOURCE_NAME = 'המתכונים של אמא (tweizer1983)';
const TAG = ['המתכונים של אמא', "Mom's recipes"];
const CATEGORY = {
  soups: { en: 'Soups', course: 'soup' },
  cakes: { en: 'Cakes', course: 'dessert' },
  vintage: { en: 'Vintage', course: null },
  'meat-stews': { en: 'Meat stews', course: 'main', diet: ['meat'] },
  fish: { en: 'Fish', course: 'main', main: ['fish'] },
};
const FRIDAY_NIGHT = ['gefilte-fish', 'sweet-and-sour-fish', 'chicken-soup', 'grandma-silvi-honey-cake'];

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const force = process.argv.includes('--force');
const exists = (p) => access(p).then(() => true, () => false);

async function fetchCategories() {
  const page = await (await fetch(SITE)).text();
  const src = page.match(/<script[^>]+src="([^"]+\.js)"/)?.[1];
  if (!src) throw new Error('bundle script not found');
  const js = await (await fetch(new URL(src, SITE))).text();
  const start = js.search(/=\[\{slug:`[\w-]+`,name:`[^`]*`,recipes:\[/) + 1;
  if (start < 1) throw new Error('recipe array not found in bundle');
  let depth = 0, i = start, quote = null;
  for (; i < js.length; i++) {
    const c = js[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (c === '`' || c === '"' || c === "'") quote = c;
    else if (c === '[' || c === '{') depth++;
    else if ((c === ']' || c === '}') && --depth === 0) break;
  }
  const literal = js.slice(start, i + 1);
  if (/[()]|\$\{/.test(literal.replace(/`[^`]*`/g, ''))) throw new Error('recipe array is not a plain literal');
  return vm.runInNewContext(`(${literal})`, Object.create(null), { timeout: 1000 });
}

const GENERIC_STEPS = /^אופן (ה)?הכנה$/;
const GENERIC_INGREDIENTS = /^(ה)?מצרכים$/;

function toRecipe(cat, r, id) {
  const meta = CATEGORY[cat.slug] || {};
  const sections = r.sections || [];
  const ingredients = sections.filter((s) => s.kind === 'ingredients').map((s) => ({
    ...(GENERIC_INGREDIENTS.test(s.title?.trim() || '') ? {} : { title: { he: s.title } }),
    items: s.items,
  }));
  const steps = sections.filter((s) => s.kind === 'steps').flatMap((s) => s.items.map((text, n) =>
    (n === 0 && s.title && !GENERIC_STEPS.test(s.title.trim()) ? `${s.title}: ${text}` : text)));
  const notes = sections.flatMap((s) => s.notes || []);
  return {
    id, lang: 'he',
    title: { he: r.name },
    summary: notes.length ? { he: notes.join(' ') } : {},
    course: meta.course, main: meta.main, diet: meta.diet,
    tags: { he: [TAG[0], cat.name], en: [TAG[1], meta.en || cat.slug] },
    ingredients, steps: steps.length ? steps : ['לערבב היטב את כל המרכיבים'],
    source: { url: `${SITE}${cat.slug}/${r.slug}`, name: SOURCE_NAME },
    author: SOURCE_NAME,
  };
}

const categories = await fetchCategories();
const taken = new Set((await buildLocalIndex(DATA)).recipes.map((e) => e.id));
const ids = [];
let written = 0;
for (const cat of categories) {
  for (const r of cat.recipes) {
    const own = join(DATA, 'recipes', `${r.slug}.json`);
    const mine = (await exists(own)) && JSON.parse(await readFile(own, 'utf8')).source?.url?.startsWith(SITE);
    const id = taken.has(r.slug) && !mine ? `mom-${r.slug}` : r.slug;
    ids.push(id);
    const file = join(DATA, 'recipes', `${id}.json`);
    if (!force && (await exists(file))) continue;
    const { recipe, errors } = normalizeRecipe(toRecipe(cat, r, id));
    if (errors.length) { console.warn(`skip ${id}: ${errors.join(', ')}`); ids.pop(); continue; }
    await writeFile(file, JSON.stringify(recipe, null, 2) + '\n');
    written++;
  }
}

const cfile = join(DATA, 'collections.json');
const cols = JSON.parse(await readFile(cfile, 'utf8'));
const mine = {
  id: 'moms-recipes',
  title: { he: 'המתכונים של אמא', en: "Mom's recipes" },
  description: {
    he: `מתכונים משפחתיים מהאתר "המתכונים של אמא" (tweizer1983.github.io/moms-recipes), באדיבות בעלת האתר.`,
    en: `Family recipes from the "Mom's recipes" site (tweizer1983.github.io/moms-recipes), courtesy of its owner.`,
  },
  recipeIds: ids,
};
const next = [...cols.filter((c) => c.id !== mine.id), mine].map((c) => (c.id === 'friday-night'
  ? { ...c, recipeIds: [...new Set([...c.recipeIds, ...FRIDAY_NIGHT.filter((x) => ids.includes(x))])] } : c));
await writeFile(cfile, JSON.stringify(next, null, 2) + '\n');
const idx = await buildLocalIndex(DATA);
console.log(`moms-recipes: ${written} written, ${ids.length} in collection; index ${idx.recipes.length} recipes`);
