import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { normalize, variants, slugify } from '../web/js/shared/text.js';
import { parseIngredientLine, formatQty } from '../web/js/shared/units.js';
import { SearchIndex } from '../web/js/shared/search.js';
import { parseQueryRules } from '../web/js/shared/rules.js';
import { normalizeRecipe, buildIndex } from '../web/js/shared/recipe.js';
import { extractJson, sanitizeSvg } from '../web/js/shared/prompts.js';
import { mergeLang, runAiTask } from '../web/js/shared/ai-tasks.js';
import { findRecipeLd, ldToPartial, crawlSite } from '../api/src/importer.js';

const tax = JSON.parse(readFileSync('data/taxonomy.json', 'utf8'));
const recipes = readdirSync('data/recipes').map((f) => JSON.parse(readFileSync(`data/recipes/${f}`, 'utf8')));
const idx = new SearchIndex(buildIndex(recipes).recipes, tax);
const ids = (q, f, s) => idx.search(q, f, s).map((d) => d.id);

test('hebrew normalization: niqqud, final letters, geresh', () => {
  assert.equal(normalize('שָׁלוֹם'), 'שלומ');
  assert.equal(normalize('מג׳דרה'), 'מגדרה');
  assert.ok(variants('והעגבניות').some((v) => v.term === 'עגבני'));
  assert.equal(slugify('שקשוקה'), 'shkshvkh');
});

test('ingredient parsing', () => {
  assert.deepEqual(parseIngredientLine('2 כוסות קמח'), { q: 2, u: 'cup', n: 'קמח' });
  assert.deepEqual(parseIngredientLine('1 1/2 cups flour'), { q: 1.5, u: 'cup', n: 'flour' });
  assert.equal(parseIngredientLine('חצי כוס סוכר').q, 0.5);
  assert.equal(parseIngredientLine('1 ק"ג תפוחי אדמה').u, 'kg');
  assert.equal(formatQty(0.5), '½');
  assert.equal(formatQty(1.333), '1⅓');
});

test('search: hebrew prefixes and plurals, both languages', () => {
  assert.ok(ids('בביצים').includes('shakshuka'));
  assert.ok(ids('tomatoes').includes('shakshuka'));
  assert.deepEqual(ids('שקשוקה'), ['shakshuka']);
  assert.ok(ids('lentil').includes('majadra'));
  assert.ok(ids('פסט').includes('pasta-pomodoro')); // as-you-type prefix
});

test('rules parser: natural language to filters', () => {
  const p = parseQueryRules('ארוחת ערב איטלקית מהירה בלי גבינה', tax);
  assert.deepEqual(p.filters.cuisine, ['italian']);
  assert.equal(p.filters.maxTime, 30);
  assert.deepEqual(p.filters.exclude, ['cheese']);
  assert.deepEqual(p.keywords, []);
  // excluding cheese also drops recipes that list parmesan
  assert.ok(!ids('', p.filters).includes('pasta-pomodoro'));
  const g = parseQueryRules('קינוח ללא גלוטן', tax);
  assert.deepEqual(g.filters.diet, ['gluten-free']);
  assert.deepEqual(parseQueryRules('something vegan under 20 minutes', tax).filters.maxTime, 20);
});

test('recipe normalization validates and coerces', () => {
  const { recipe, errors } = normalizeRecipe({ title: { he: 'בדיקה' }, ingredients: [{ items: ['2 כוסות קמח'] }], steps: ['לערבב'] });
  assert.deepEqual(errors, []);
  assert.equal(recipe.ingredients[0].items[0].u, 'cup');
  assert.ok(normalizeRecipe({}).errors.length >= 1);
});

test('AI helpers: JSON extraction, SVG sanitizing, language merge', () => {
  assert.deepEqual(extractJson('Sure!\n```json\n{"a":{"b":"}"}}\n```'), { a: { b: '}' } });
  const svg = sanitizeSvg('<svg onload="x()"><script>alert(1)</script><a href="https://evil"><rect/></a></svg>');
  assert.ok(!/script|onload|evil/.test(svg));
  const merged = mergeLang({ title: { he: 'א' }, steps: [{ text: { he: 'ב' } }], ingredients: [] }, { title: { en: 'A' }, steps: [{ text: { en: 'B' } }] }, 'en');
  assert.equal(merged.title.en, 'A');
  assert.equal(merged.steps[0].text.en, 'B');
  assert.equal(merged.title.he, 'א');
});

test('importer: schema.org Recipe JSON-LD', () => {
  const html = `<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":"Recipe","name":"Pancakes","recipeYield":"4 servings","totalTime":"PT25M","recipeIngredient":["1 1/2 cups flour","2 eggs"],"recipeInstructions":[{"@type":"HowToStep","text":"Mix."},{"@type":"HowToStep","text":"Fry."}]}]}</script>`;
  const p = ldToPartial(findRecipeLd(html));
  assert.equal(p.title.en, 'Pancakes');
  assert.equal(p.servings, 4);
  assert.equal(p.time.total, 25);
  assert.equal(p.ingredients[0].items[0].q, 1.5);
  assert.equal(p.steps.length, 2);
});

test('crawler: same-site links only, flags recipe pages', async () => {
  const ld = '<script type="application/ld+json">{"@type":"Recipe","name":"Soup"}</script>';
  const site = {
    'https://s.test/': '<title>Home</title><a href="/soup">s</a><a href="/about#x">a</a><a href="https://other.test/r">o</a><a href="/pic.jpg">p</a>',
    'https://s.test/soup': `${ld}<a href="/">home</a>`,
    'https://s.test/about': '<p>מצרכים: קמח</p>',
  };
  const fetched = [];
  const fetchPage = async (url) => { fetched.push(url); return { contentType: 'text/html', buffer: Buffer.from(site[url] || '') }; };
  const pages = await crawlSite('https://s.test/', { fetchPage });
  assert.deepEqual(fetched, ['https://s.test/', 'https://s.test/soup', 'https://s.test/about']);
  assert.deepEqual(pages, [{ url: 'https://s.test/soup', title: 'Soup', structured: true }, { url: 'https://s.test/about', title: 'https://s.test/about', structured: false }]);
  assert.equal((await crawlSite('https://s.test/', { fetchPage, max: 1 })).length, 0);
});

test('AI enrich keeps Hebrew, fills gaps, unions tags', async () => {
  const recipe = normalizeRecipe({ title: { he: 'מרק' }, tags: { he: ['אמא'] }, ingredients: [{ items: ['1 בצל'] }], steps: ['לבשל'] }).recipe;
  const reply = {
    title: { he: 'שונה', en: 'Soup' }, summary: { he: 'מרק חם', en: 'Hot soup' }, course: 'soup', cuisine: 'nope', main: ['vegetables', 'bad'], diet: ['vegan'],
    time: { prep: 5, cook: 20, total: 25 }, servings: 6, effort: 1, tags: { he: ['חורף', 'אמא'], en: ['winter'] },
    ingredients: [{ items: [{ q: 1, n: { he: 'בצל', en: 'onion' } }] }],
    steps: [{ text: { he: 'לקצוץ', en: 'Chop' }, uses: [0] }, { text: { he: 'לבשל', en: 'Cook' } }],
  };
  const { recipe: r } = await runAiTask('enrich', { recipe }, { taxonomy: tax, complete: async () => JSON.stringify(reply) });
  assert.equal(r.title.he, 'מרק');
  assert.equal(r.title.en, 'Soup');
  assert.equal(r.ingredients[0].items[0].n.en, 'onion');
  assert.equal(r.steps.length, 2);
  assert.deepEqual([r.course, r.cuisine, r.main, r.diet, r.servings, r.time.total], ['soup', null, ['vegetables'], ['vegan'], 6, 25]);
  assert.deepEqual(r.tags, { he: ['אמא', 'חורף'], en: ['winter'] });
});

test('diff: sequences, words and recipe parts', async () => {
  const { diffSeq, diffWords, recipeDiff } = await import('../web/js/shared/diff.js');
  assert.deepEqual(diffSeq(['a', 'b', 'c'], ['a', 'x', 'c']).map((o) => o.t + o.v).join(' '), '=a -b +x =c');
  assert.deepEqual(diffWords('slow cooked soup', 'quick soup').filter((o) => o.t !== '=').map((o) => o.t + o.v), ['-slow', '- ', '-cooked', '+quick']);
  const a = { title: { he: 'מרק', en: 'Soup' }, steps: [{ text: { he: 'לחתוך', en: 'Cut' } }], ingredients: [{ items: [{ q: 2, n: { he: 'גזר', en: 'carrots' } }] }], servings: 4 };
  const b = { ...a, title: { he: 'מרק', en: 'Carrot soup' }, steps: [{ text: { he: 'לחתוך', en: 'Cut' } }, { text: { he: 'לבשל', en: 'Cook' }, timer: 600 }], servings: 6 };
  const parts = recipeDiff(a, b);
  assert.deepEqual(parts.map((p) => `${p.key}:${p.lang}`), ['title:en', 'steps:he', 'steps:en', 'details:null']);
  assert.equal(parts.find((p) => p.key === 'steps' && p.lang === 'en').ops.at(-1).v, "Cook ⏱ 10'");
  assert.deepEqual(recipeDiff(a, structuredClone(a)), []);
});
