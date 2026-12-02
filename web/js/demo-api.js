// Demo adapter: same interface as HttpApi, data embedded in the page, edits kept in this browser,
// AI answered by Claude through the artifact runtime ("free" = quick model, "premium" = strongest model).
import { normalizeRecipe, buildIndex } from './shared/recipe.js';
import { runAiTask } from './shared/ai-tasks.js';

const KEY = 'cb.demo.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };

export class DemoApi {
  constructor(seed) {
    this.seed = seed; // { recipes: [], taxonomy, collections }
    const saved = load();
    this.recipes = new Map((saved?.recipes || seed.recipes).map((r) => [r.id, r]));
    this.collections = saved?.collections || seed.collections;
    this.texts = saved?.texts || {};
    this.role = saved?.role || 'admin';
    this.sample = null;
    this.sampleReady = globalThis.claude?.use ? globalThis.claude.use('sample').then((s) => (this.sample = s)).catch(() => null) : Promise.resolve(null);
  }

  #persist() {
    try { localStorage.setItem(KEY, JSON.stringify({ recipes: [...this.recipes.values()], collections: this.collections, texts: this.texts, role: this.role })); } catch { /* storage unavailable */ }
  }
  #index() { return buildIndex([...this.recipes.values()]); }
  #me() {
    const map = { admin: { email: 'admin@demo', name: 'Demo admin' }, viewer: { email: 'viewer@demo', name: 'Demo viewer' } };
    return { role: this.role, user: map[this.role] || null, demo: true };
  }
  #guard() { if (this.role !== 'admin') { const e = new Error('Admins only'); e.status = 403; throw e; } }

  async boot() {
    return { index: this.#index(), taxonomy: this.seed.taxonomy, collections: this.collections, texts: this.texts, me: this.#me() };
  }
  async getRecipe(id) {
    const r = this.recipes.get(id);
    if (!r) { const e = new Error('Not found'); e.status = 404; throw e; }
    return structuredClone(r);
  }
  async me() { return this.#me(); }
  async setRole(role) { this.role = role; this.#persist(); return this.#me(); }
  async signOut() { return this.setRole('guest'); }

  async saveRecipe(input) {
    this.#guard();
    const prev = input.id && this.recipes.get(input.id);
    const { recipe, errors } = normalizeRecipe({ ...input, createdAt: prev?.createdAt, author: prev?.author || 'admin@demo' });
    if (errors.length) { const e = new Error(errors.join(', ')); e.status = 400; e.details = errors; throw e; }
    if (!prev && this.recipes.has(recipe.id)) recipe.id = `${recipe.id}-${Date.now().toString(36).slice(-4)}`;
    this.recipes.set(recipe.id, recipe);
    this.#persist();
    return { recipe, index: this.#index() };
  }
  async deleteRecipe(id) { this.#guard(); this.recipes.delete(id); this.#persist(); return { index: this.#index() }; }
  async setScore(id, score) {
    this.#guard();
    const r = this.recipes.get(id);
    r.score = Math.max(0, Math.min(5, Number(score)));
    r.updatedAt = new Date().toISOString();
    this.#persist();
    return { recipe: r, index: this.#index() };
  }
  async saveTexts(texts) { this.#guard(); this.texts = texts; this.#persist(); return { texts }; }
  async saveCollections(list) { this.#guard(); this.collections = list; this.#persist(); return { collections: list }; }
  async reindex() { this.#guard(); return { index: this.#index() }; }
  async tags() {
    this.#guard();
    const counts = new Map();
    for (const r of this.recipes.values()) for (const lang of Object.keys(r.tags || {})) for (const tag of r.tags[lang]) counts.set(`${lang}\u0000${tag}`, (counts.get(`${lang}\u0000${tag}`) || 0) + 1);
    return { tags: [...counts].map(([k, count]) => { const [lang, tag] = k.split('\u0000'); return { lang, tag, count }; }).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)) };
  }
  async retag(lang, from, to) {
    this.#guard();
    const target = String(to || '').trim().slice(0, 40);
    const changed = [];
    for (const r of this.recipes.values()) {
      if (!r.tags?.[lang]?.includes(from)) continue;
      r.tags[lang] = [...new Set(r.tags[lang].map((x) => (x === from ? target : x)).filter(Boolean))];
      changed.push(r.id);
    }
    this.#persist();
    return { changed, index: this.#index() };
  }
  async crawl() { const e = new Error('demo-no-url'); e.code = 'demo-no-url'; throw e; }
  async reset() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

  async aiStatus() {
    await this.sampleReady;
    const ok = !!this.sample;
    return {
      free: { configured: ok, provider: 'claude (artifact)', model: 'quick tier' },
      premium: { configured: ok, provider: 'claude (artifact)', model: 'complex tier' },
      public: 'rules',
    };
  }

  async media() { throw new Error('Not available in the demo'); }

  async ai(task, payload) {
    this.#guard(); // models are for admins only — viewers get the local rules engine
    if (payload.url) { const e = new Error('demo-no-url'); e.code = 'demo-no-url'; throw e; }
    await this.sampleReady;
    if (!this.sample) {
      if (task === 'search') return runAiTask(task, payload, { taxonomy: this.seed.taxonomy, complete: async () => { throw new Error('AI unavailable'); } });
      throw new Error('AI is not available in this view');
    }
    const ctx = {
      taxonomy: this.seed.taxonomy,
      entries: this.#index().recipes,
      complete: async ({ system, user }, { tier }) => {
        const res = await this.sample(`${system}\n\n${user}`, { modelTier: tier === 'premium' ? 'complex' : 'quick', cache: true });
        return res.text;
      },
    };
    const out = await runAiTask(task, payload, ctx);
    if (task === 'cover') return { image: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(out.svg)}` };
    return out;
  }
}
