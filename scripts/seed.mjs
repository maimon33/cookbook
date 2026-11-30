#!/usr/bin/env node
// Expand scripts/seed-src.mjs into data/recipes/*.json + data/collections.json, then rebuild data/index.json.
// Usage: node scripts/seed.mjs [--force]   (won't overwrite existing recipes without --force)
import { mkdir, writeFile, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import src, { collections } from './seed-src.mjs';
import { normalizeRecipe } from '../web/js/shared/recipe.js';
import { tokenize, variants } from '../web/js/shared/text.js';
import { buildLocalIndex } from './build-index.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'data');
const force = process.argv.includes('--force');
const exists = (p) => access(p).then(() => true, () => false);

function expand(x, i) {
  const sections = [];
  let cur = { items: [] };
  for (const row of x.ing) {
    if (!Array.isArray(row)) {
      if (cur.items.length) sections.push(cur);
      cur = { title: { he: row.title[0], en: row.title[1] }, items: [] };
      continue;
    }
    const [q, u, he, en] = row;
    cur.items.push({ q, u, n: { he, en } });
  }
  sections.push(cur);
  const flat = sections.flatMap((s) => s.items);
  // derive "uses" (which ingredients appear in each step) by matching Hebrew stems
  const stemsOf = (s) => new Set(tokenize(s).flatMap((t) => variants(t).map((v) => v.term)));
  const ingKeys = flat.map((it) => tokenize(it.n.he).flatMap((t) => variants(t).map((v) => v.term)).filter((t) => t.length > 2));
  const steps = x.steps.map(([he, en, timer]) => {
    const st = stemsOf(he);
    const uses = ingKeys.map((ks, idx) => (ks.slice(0, 2).some((k) => st.has(k)) ? idx : -1)).filter((n) => n >= 0);
    return { text: { he, en }, timer: timer || null, uses };
  });
  const day = new Date(Date.UTC(2026, 10, 1 + i)).toISOString();
  return {
    id: x.id, lang: 'he',
    title: { he: x.t[0], en: x.t[1] }, summary: { he: x.s[0], en: x.s[1] },
    cuisine: x.c, course: x.co, main: x.m, diet: x.d, effort: x.e,
    time: { prep: x.time[0], cook: x.time[1], total: x.time[2] ?? x.time[0] + x.time[1] },
    servings: x.sv, score: x.sc, tags: { he: x.tags[0], en: x.tags[1] },
    ingredients: sections, steps, createdAt: day, author: 'seed',
  };
}

await mkdir(join(DATA, 'recipes'), { recursive: true });
let written = 0;
for (const [i, x] of src.entries()) {
  const file = join(DATA, 'recipes', `${x.id}.json`);
  if (!force && (await exists(file))) continue;
  const { recipe, errors } = normalizeRecipe(expand(x, i), { now: new Date(Date.UTC(2026, 10, 1 + i)).toISOString() });
  if (errors.length) throw new Error(`${x.id}: ${errors.join(', ')}`);
  await writeFile(file, JSON.stringify(recipe, null, 2) + '\n');
  written++;
}
const cfile = join(DATA, 'collections.json');
if (force || !(await exists(cfile))) {
  const out = collections.map((c) => ({ id: c.id, title: { he: c.title[0], en: c.title[1] }, description: { he: c.description[0], en: c.description[1] }, recipeIds: c.recipeIds }));
  await writeFile(cfile, JSON.stringify(out, null, 2) + '\n');
}
const idx = await buildLocalIndex(DATA);
console.log(`seed: wrote ${written} recipes, index has ${idx.recipes.length}`);
