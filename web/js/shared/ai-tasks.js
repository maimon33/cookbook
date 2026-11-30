// The AI engine's task logic, independent of which model answers.
// ctx.complete({system, user}, {tier, task}) -> Promise<string>   (server: provider chain, demo: Claude in the artifact)
import { promptParseQuery, promptExtractRecipe, promptEnrich, promptTranslate, promptBreakSteps, promptCoverSvg, promptCollections, extractJson, sanitizeSvg } from './prompts.js';
import { parseQueryRules } from './rules.js';
import { normalizeRecipe, LANGS } from './recipe.js';
import { EMPTY_FILTERS } from './search.js';

export const AI_TASKS = ['search', 'import', 'enrich', 'translate', 'steps', 'cover', 'collections'];

export async function runAiTask(task, payload, ctx) {
  const { taxonomy: tax } = ctx;
  const tier = payload.tier === 'premium' ? 'premium' : 'free';
  const ask = (p) => ctx.complete(p, { tier, task });

  switch (task) {
    case 'search': {
      const q = String(payload.q || '').slice(0, 300);
      try {
        const out = extractJson(await ask(promptParseQuery(q, tax, payload.lang || 'he')));
        return { keywords: (out.keywords || []).map(String).slice(0, 8), filters: cleanFilters(out.filters, tax), explain: out.explain || null, engine: tier };
      } catch (e) {
        if (ctx.noFallback) throw e;
        return { ...parseQueryRules(q, tax), fallback: String(e.message || e) };
      }
    }
    case 'import': {
      let text = String(payload.text || '');
      let partial = null;
      if (payload.url) {
        if (!ctx.fetchSource) throw new Error('URL import is not available here');
        const src = await ctx.fetchSource(payload.url);
        text = src.text;
        partial = src.partial;
      }
      if (!text.trim() && !partial) throw new Error('Nothing to import');
      let draft;
      try {
        draft = extractJson(await ask(promptExtractRecipe(text, tax, { url: payload.url, partial })));
      } catch (e) {
        if (!partial) throw e;
        draft = partial; // structured data alone is still a usable draft
      }
      if (partial?.image && !draft.image) draft.image = partial.image;
      draft.source = payload.url ? { url: payload.url, name: hostOf(payload.url) } : draft.source;
      const { recipe, errors } = normalizeRecipe(draft);
      return { recipe, errors };
    }
    case 'enrich': {
      const r = payload.recipe;
      const out = extractJson(await ask(promptEnrich(r, tax)));
      const merged = mergeLang({ ...r, steps: Array.isArray(out.steps) && out.steps.length ? out.steps : r.steps }, out, 'en');
      const keysIn = (dim, v) => (Array.isArray(v) ? v : []).filter((k) => tax?.[dim]?.items?.[k]);
      if (!r.summary?.he && out.summary?.he) merged.summary = { ...merged.summary, he: out.summary.he };
      if (!r.time?.total) Object.assign(merged, { time: out.time, servings: out.servings ?? r.servings, effort: out.effort ?? r.effort });
      if (!r.cuisine) merged.cuisine = keysIn('cuisine', [out.cuisine])[0] || null;
      if (!r.course) merged.course = keysIn('course', [out.course])[0] || null;
      if (!r.main?.length) merged.main = keysIn('main', out.main);
      if (!r.diet?.length) merged.diet = keysIn('diet', out.diet);
      merged.tags = Object.fromEntries(LANGS.map((l) => [l, [...new Set([...(r.tags?.[l] || []), ...(out.tags?.[l] || []).map(String)])].slice(0, 20)]));
      return { recipe: merged };
    }
    case 'translate': {
      const to = LANGS.includes(payload.to) ? payload.to : 'en';
      const out = extractJson(await ask(promptTranslate(payload.recipe, to)));
      return { recipe: mergeLang(payload.recipe, out, to) };
    }
    case 'steps': {
      const out = extractJson(await ask(promptBreakSteps(payload.recipe)));
      if (!Array.isArray(out.steps) || !out.steps.length) throw new Error('No steps returned');
      return { recipe: { ...payload.recipe, steps: out.steps } };
    }
    case 'cover': {
      const svg = sanitizeSvg(await ask(promptCoverSvg(payload.recipe)));
      return { svg };
    }
    case 'collections': {
      const entries = ctx.entries || [];
      const ids = new Set(entries.map((e) => e.id));
      const out = extractJson(await ask(promptCollections(entries.slice(0, 400), tax)));
      const collections = (out.collections || []).map((c) => ({
        id: String(c.id || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 50),
        title: c.title || {}, description: c.description || {},
        recipeIds: (c.recipeIds || []).filter((id) => ids.has(id)),
      })).filter((c) => c.id && c.recipeIds.length >= 2);
      return { collections };
    }
    default:
      throw new Error(`Unknown AI task: ${task}`);
  }
}

function cleanFilters(f = {}, tax) {
  const out = EMPTY_FILTERS();
  for (const dim of ['cuisine', 'course', 'main', 'diet']) out[dim] = (f[dim] || []).filter((k) => tax?.[dim]?.items?.[k]);
  out.exclude = (f.exclude || []).filter((k) => tax?.main?.items?.[k]);
  out.excludeText = (f.excludeText || []).map(String).slice(0, 5);
  out.maxTime = Number(f.maxTime) > 0 ? Number(f.maxTime) : null;
  out.effortMax = [1, 2, 3].includes(Number(f.effortMax)) ? Number(f.effortMax) : null;
  return out;
}

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } };

/** Copy only language `to` from the model's output into the original recipe, position by position. */
export function mergeLang(orig, out, to) {
  const r = structuredClone(orig);
  const set = (obj, key, val) => { if (typeof val === 'string' && val.trim()) { obj[key] = { ...(obj[key] || {}), [to]: val.trim() }; } };
  set(r, 'title', out.title?.[to]);
  set(r, 'summary', out.summary?.[to]);
  if (Array.isArray(out.tags?.[to])) r.tags = { ...(r.tags || {}), [to]: out.tags[to].map(String).slice(0, 20) };
  (r.ingredients || []).forEach((sec, si) => {
    const osec = out.ingredients?.[si];
    if (sec.title) set(sec, 'title', osec?.title?.[to]);
    sec.items.forEach((it, ii) => set(it, 'n', osec?.items?.[ii]?.n?.[to]));
  });
  (r.steps || []).forEach((st, i) => set(st, 'text', out.steps?.[i]?.text?.[to]));
  return r;
}
