// Recipe repository over a storage driver: recipes/<id>.json + index.json + collections.json + images/.
import { createHash } from 'node:crypto';
import { normalizeRecipe, buildIndex, toIndexEntry } from '../../web/js/shared/recipe.js';
import { slugify } from '../../web/js/shared/text.js';
import { safeFetch } from './importer.js';

export function createRepo(storage, config) {
  let indexCache = null;
  let queue = Promise.resolve();
  const serial = (fn) => (queue = queue.then(fn, fn)); // one writer at a time (single container)

  const readJson = async (key, fallback = null) => {
    const obj = await storage.get(key);
    return obj ? JSON.parse(obj.body.toString('utf8')) : fallback;
  };
  const writeJson = (key, value, pretty = false) => storage.put(key, Buffer.from(JSON.stringify(value, null, pretty ? 2 : 0)), 'application/json; charset=utf-8');

  async function getIndex() {
    if (!indexCache) indexCache = (await readJson('index.json')) || (await reindex());
    return indexCache;
  }
  async function writeIndex(entries) {
    indexCache = { version: 1, generatedAt: new Date().toISOString(), recipes: entries };
    await writeJson('index.json', indexCache);
    return indexCache;
  }

  async function reindex() {
    const keys = (await storage.list('recipes')).filter((k) => k.endsWith('.json'));
    const recipes = [];
    for (const k of keys) { try { recipes.push(await readJson(k)); } catch (e) { console.warn(`[reindex] skip ${k}: ${e.message}`); } }
    const idx = buildIndex(recipes);
    await writeJson('index.json', idx);
    indexCache = idx;
    return idx;
  }

  async function putImage(buffer, ext, id) {
    const hash = createHash('sha256').update(buffer).digest('hex').slice(0, 10);
    const key = `images/${slugify(id)}-${hash}.${ext}`;
    await storage.put(key, buffer, ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`);
    return key;
  }

  /** Remote https images and data: URIs are copied into our storage so we never hotlink. */
  async function localizeImage(image, id) {
    if (!image) return null;
    const data = image.match(/^data:image\/(svg\+xml|png|jpeg|webp)(;base64)?,(.*)$/s);
    if (data) {
      const ext = { 'svg+xml': 'svg', png: 'png', jpeg: 'jpg', webp: 'webp' }[data[1]];
      const buf = data[2] ? Buffer.from(data[3], 'base64') : Buffer.from(decodeURIComponent(data[3]));
      return putImage(buf, ext, id);
    }
    if (/^https:\/\/images\.unsplash\.com\//.test(image)) return image; // Unsplash requires hotlinking
    if (/^https:\/\//.test(image)) {
      try {
        const { buffer, contentType } = await safeFetch(image, { accept: 'image/*', maxBytes: 6 * 1024 * 1024 });
        const ext = /png/.test(contentType) ? 'png' : /webp/.test(contentType) ? 'webp' : /svg/.test(contentType) ? null : /jpe?g/.test(contentType) ? 'jpg' : null;
        return ext ? putImage(buffer, ext, id) : null;
      } catch (e) { console.warn(`[image] could not fetch ${image}: ${e.message}`); return null; }
    }
    return image.startsWith('images/') ? image : null;
  }

  const saveRecipe = (input, user) => serial(async () => {
    const isNew = !input.id || !(await storage.get(`recipes/${slugify(input.id)}.json`));
    const prev = isNew ? null : await readJson(`recipes/${slugify(input.id)}.json`);
    const { recipe, errors } = normalizeRecipe({ ...input, createdAt: prev?.createdAt, author: prev?.author || user?.email });
    if (errors.length) throw Object.assign(new Error(errors.join(', ')), { status: 400, details: errors });
    if (isNew) {
      let id = recipe.id, n = 2;
      while (await storage.get(`recipes/${id}.json`)) id = `${recipe.id}-${n++}`;
      recipe.id = id;
    }
    recipe.image = await localizeImage(recipe.image, recipe.id);
    if (!recipe.image) delete recipe.image;
    recipe.bg = await localizeImage(recipe.bg, `${recipe.id}-bg`);
    if (!recipe.bg) delete recipe.bg;
    await writeJson(`recipes/${recipe.id}.json`, recipe, true);
    const idx = await getIndex();
    await writeIndex([toIndexEntry(recipe), ...idx.recipes.filter((e) => e.id !== recipe.id)]);
    return { recipe, isNew };
  });

  const deleteRecipe = (id) => serial(async () => {
    const key = `recipes/${slugify(id)}.json`;
    if (!(await storage.get(key))) throw Object.assign(new Error('Not found'), { status: 404 });
    await storage.del(key);
    const idx = await getIndex();
    await writeIndex(idx.recipes.filter((e) => e.id !== id));
    const cols = await readJson('collections.json', []);
    if (cols.some((c) => c.recipeIds.includes(id))) await writeJson('collections.json', cols.map((c) => ({ ...c, recipeIds: c.recipeIds.filter((x) => x !== id) })), true);
  });

  const setScore = (id, score) => serial(async () => {
    const r = await readJson(`recipes/${slugify(id)}.json`);
    if (!r) throw Object.assign(new Error('Not found'), { status: 404 });
    r.score = Math.max(0, Math.min(5, Math.round(Number(score) * 2) / 2));
    r.updatedAt = new Date().toISOString();
    await writeJson(`recipes/${r.id}.json`, r, true);
    const idx = await getIndex();
    await writeIndex(idx.recipes.map((e) => (e.id === r.id ? toIndexEntry(r) : e)));
    return r;
  });

  const saveCollections = (list) => serial(async () => {
    if (!Array.isArray(list)) throw Object.assign(new Error('Expected an array'), { status: 400 });
    const ids = new Set((await getIndex()).recipes.map((e) => e.id));
    const clean = list.slice(0, 100).map((c) => ({
      id: slugify(c.id || c.title?.en || c.title?.he),
      title: { he: String(c.title?.he || '').slice(0, 120), en: String(c.title?.en || '').slice(0, 120) },
      description: { he: String(c.description?.he || '').slice(0, 400), en: String(c.description?.en || '').slice(0, 400) },
      recipeIds: (c.recipeIds || []).filter((x) => ids.has(x)),
    }));
    await writeJson('collections.json', clean, true);
    return clean;
  });

  const saveTexts = (input) => serial(async () => {
    const clean = {};
    for (const lang of ['he', 'en']) {
      clean[lang] = {};
      for (const [k, v] of Object.entries(input?.[lang] || {}).slice(0, 500)) {
        const text = String(v ?? '').trim().slice(0, 600);
        if (/^\w{1,40}$/.test(k) && text) clean[lang][k] = text;
      }
    }
    await writeJson('texts.json', clean, true);
    return clean;
  });

  async function allRecipes() {
    const keys = (await storage.list('recipes')).filter((k) => k.endsWith('.json'));
    return Promise.all(keys.map((k) => readJson(k)));
  }

  async function listTags() {
    const counts = new Map();
    for (const r of await allRecipes()) {
      for (const lang of Object.keys(r.tags || {})) for (const tag of r.tags[lang]) {
        const k = `${lang}\u0000${tag}`;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    return [...counts].map(([k, count]) => { const [lang, tag] = k.split('\u0000'); return { lang, tag, count }; })
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }

  /** Rename `from` to `to` in every recipe (merges when `to` already exists); an empty `to` deletes the tag. */
  const retag = (lang, from, to) => serial(async () => {
    const target = String(to || '').trim().slice(0, 40);
    const changed = [];
    for (const r of await allRecipes()) {
      const tags = r.tags?.[lang] || [];
      if (!tags.includes(from)) continue;
      r.tags[lang] = [...new Set(tags.map((x) => (x === from ? target : x)).filter(Boolean))];
      r.updatedAt = new Date().toISOString();
      await writeJson(`recipes/${r.id}.json`, r, true);
      changed.push(r);
    }
    if (changed.length) {
      const byId = new Map(changed.map((r) => [r.id, toIndexEntry(r)]));
      await writeIndex((await getIndex()).recipes.map((e) => byId.get(e.id) || e));
    }
    return changed.map((r) => r.id);
  });

  async function getAdmins() {
    // optional data/admins.json: ["a@x.com", ...] so the list can change without a redeploy
    try { return ((await readJson('admins.json', [])) || []).map((e) => String(e).toLowerCase()); } catch { return []; }
  }

  return {
    readJson, getIndex, reindex, saveRecipe, deleteRecipe, setScore, saveCollections, saveTexts, getAdmins, putImage, listTags, retag,
    getRecipe: (id) => readJson(`recipes/${slugify(id)}.json`),
    getTaxonomy: () => readJson('taxonomy.json', {}),
  };
}

/** Purge Cloudflare's edge cache for changed data files (optional). */
export async function purgeCdn(config, keys) {
  const { zoneId, apiToken } = config.cloudflare;
  if (!zoneId || !apiToken || !config.publicUrl) return;
  const base = config.dataBase.startsWith('http') ? config.dataBase : `${config.publicUrl}${config.dataBase}`;
  try {
    await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ files: keys.map((k) => `${base}/${k}`) }),
    });
  } catch (e) { console.warn(`[cdn] purge failed: ${e.message}`); }
}

/** Post to Slack when a recipe is added (optional). */
export async function notifySlack(config, recipe) {
  if (!config.slackWebhook) return;
  const url = config.publicUrl ? `${config.publicUrl}/#r-${recipe.id}` : '';
  const text = `🍳 מתכון חדש: *${recipe.title.he || recipe.title.en}*${recipe.title.en && recipe.title.he ? ` (${recipe.title.en})` : ''}${url ? `\n${url}` : ''}`;
  try { await fetch(config.slackWebhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }); }
  catch (e) { console.warn(`[slack] ${e.message}`); }
}
