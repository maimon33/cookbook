// Prompt builders for every AI task. Shared so the API (free/premium providers)
// and the live demo (Claude via the artifact runtime) behave identically.
import { UNITS } from './units.js';
import { flatIngredients } from './recipe.js';

const taxonomyBrief = (tax) =>
  ['cuisine', 'course', 'main', 'diet']
    .map((dim) => `${dim}: ${Object.keys(tax?.[dim]?.items || {}).join(', ')}`)
    .join('\n');

const RECIPE_SHAPE = `{
  "title": {"he": "...", "en": "..."},
  "summary": {"he": "one or two inviting sentences", "en": "..."},
  "cuisine": "<cuisine key>", "course": "<course key>",
  "main": ["<main key>", ...], "diet": ["<diet key>", ...],
  "effort": 1|2|3, "time": {"prep": minutes, "cook": minutes, "total": minutes}, "servings": number,
  "tags": {"he": ["..."], "en": ["..."]},
  "ingredients": [{"title": {"he": "...", "en": "..."} (optional section title),
                   "items": [{"q": number|null, "q2": number|null (range max), "u": "<unit key>"|null, "n": {"he": "name + prep note", "en": "..."}}]}],
  "steps": [{"text": {"he": "...", "en": "..."}, "timer": seconds|null, "uses": [flat ingredient index, ...]}]
}`;

const RULES = `Rules:
- Hebrew is the primary language: write natural, idiomatic Israeli Hebrew (not a literal translation). Use metric units when converting.
- Unit keys: ${Object.keys(UNITS).join(', ')}. Use null when the item is counted ("3 eggs" -> q:3, u:null).
- Taxonomy keys must come from the lists below; omit what does not fit. Pick 1-3 "main" keys.
- effort: 1 = easy weeknight, 2 = some technique or time, 3 = a project.
- Each step is ONE action a cook can do without re-reading; give "timer" in seconds when the step waits on something (baking, simmering, resting).
- "uses" lists indexes into the flat ingredient list (all sections in order, starting at 0) used in that step.
- Reply with JSON only. No markdown, no commentary.`;

export function promptParseQuery(q, tax, lang) {
  return {
    system: 'You turn cooking search queries (Hebrew or English) into structured filters for a recipe database. Reply with JSON only.',
    user: `Taxonomy keys:\n${taxonomyBrief(tax)}\n\nQuery (${lang}): ${JSON.stringify(q)}\n\nReturn:
{"keywords": [free words still worth text-searching, in the query's language],
 "filters": {"cuisine": [], "course": [], "main": [], "diet": [], "effortMax": 1|2|3|null, "maxTime": minutes|null,
             "exclude": [main keys to exclude], "excludeText": [other ingredient words to exclude]},
 "explain": {"he": "short phrase of what you understood", "en": "..."}}
Only use keys that exist. Keep keywords minimal: words already expressed as filters must not repeat.`,
  };
}

export function promptExtractRecipe(text, tax, hints = {}) {
  return {
    system: 'You are the editor of a Hebrew-first bilingual cookbook. You turn messy recipe text into clean structured JSON.',
    user: `Turn the source below into this JSON shape:\n${RECIPE_SHAPE}\n\n${RULES}\n\nTaxonomy keys:\n${taxonomyBrief(tax)}\n${
      hints.url ? `\nSource URL: ${hints.url}` : ''}${hints.partial ? `\nAlready-parsed fields (trust them, fill the gaps, translate):\n${JSON.stringify(hints.partial).slice(0, 6000)}` : ''}\n\nSOURCE:\n"""\n${String(text).slice(0, 24000)}\n"""`,
  };
}

export function promptEnrich(recipe, tax) {
  return {
    system: 'You are the editor of a Hebrew-first bilingual cookbook. You complete partially filled recipes. Reply with JSON only.',
    user: `Complete this recipe and return it in this JSON shape:\n${RECIPE_SHAPE}\n\n${RULES}
- Keep every existing Hebrew text, ingredient, quantity and the ingredient order exactly; add the missing English.
- Split compound steps into single actions; never invent new ingredients.
- Estimate time, servings and effort from the method; add a short summary and 3-6 useful tags per language.\n\nTaxonomy keys:\n${taxonomyBrief(tax)}\n\nRECIPE:\n${JSON.stringify(stripHeavy(recipe))}`,
  };
}

export function promptTranslate(recipe, to) {
  const lang = to === 'he' ? 'Hebrew (natural Israeli kitchen Hebrew)' : 'English';
  return {
    system: 'You translate recipes for a bilingual cookbook. Keep structure identical. Reply with JSON only.',
    user: `Fill in every missing or empty "${to}" field with a ${lang} version, and improve awkward existing "${to}" text.
Keep all numbers, keys, units, indexes and array order exactly. Return the full recipe JSON in the same shape.\n\n${JSON.stringify(stripHeavy(recipe))}`,
  };
}

export function promptBreakSteps(recipe) {
  const flat = flatIngredients(recipe).map((it, i) => `${i}: ${it.n?.he || ''} / ${it.n?.en || ''}`).join('\n');
  return {
    system: 'You are a cooking instructor who rewrites recipe methods into clear, atomic steps for a step-by-step cook mode. Reply with JSON only.',
    user: `Rewrite the steps of this recipe.
- Split compound instructions into single actions; merge trivial fragments.
- Add helpful cues ("until golden, about 5 minutes") when the source implies them, but never invent new ingredients.
- timer: seconds for waiting steps, else null. uses: flat ingredient indexes used in the step.
- Hebrew first, English second, both complete.
Flat ingredient list:\n${flat}\n\nCurrent steps:\n${JSON.stringify(recipe.steps)}\n\nReturn: {"steps": [{"text": {"he": "...", "en": "..."}, "timer": null, "uses": []}]}`,
  };
}

export function promptCoverSvg(recipe) {
  return {
    system: 'You are an illustrator who draws flat, modern, editorial food illustrations as hand-written SVG.',
    user: `Draw a cover illustration for "${recipe.title?.en || recipe.title?.he}" (${recipe.cuisine || ''} ${recipe.course || ''}).
Main ingredients: ${flatIngredients(recipe).slice(0, 8).map((i) => i.n?.en || i.n?.he).join(', ')}.
Constraints: one <svg> element, viewBox="0 0 800 600", no text, no <script>, no external references, no <image>, no filters heavier than a soft shadow.
Use a warm, limited palette (lime-wash #eef0e8 background, sumac #9b2242, za'atar green #5e7a3a, turmeric #f2b705, ink #1d2b26), bold simple shapes, top-down or 3/4 view of the finished dish.
Reply with the SVG only.`,
  };
}

export function promptCollections(entries, tax, lang = 'he') {
  const list = entries.map((e) => `${e.id} | ${e.t?.he || ''} | ${e.t?.en || ''} | ${e.c || ''} | ${e.co || ''} | ${(e.m || []).join(',')} | ${e.tm ?? '?'}min | effort ${e.e}`).join('\n');
  return {
    system: 'You curate themed recipe collections for an Israeli home-cooking site. Reply with JSON only.',
    user: `Propose 4-6 collections that a home cook would actually browse (occasions, moods, seasons, techniques, "Friday night", "15-minute weeknight"...).
Each needs 3+ recipes from the list. Avoid collections that only repeat a single taxonomy filter.
Recipes (id | he | en | cuisine | course | main | time | effort):\n${list}\n
Return: {"collections": [{"id": "ascii-slug", "title": {"he": "...", "en": "..."}, "description": {"he": "...", "en": "..."}, "recipeIds": ["..."]}]}`,
  };
}

function stripHeavy(r) {
  const { image, createdAt, updatedAt, author, score, ...rest } = r || {};
  return rest;
}

/** Pull the first JSON object/array out of a model reply. */
export function extractJson(text) {
  const s = String(text || '').replace(/```(?:json)?/gi, '');
  const start = s.search(/[{[]/);
  if (start < 0) throw new Error('No JSON in model reply');
  const open = s[start], close = open === '{' ? '}' : ']';
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(s.slice(start, i + 1));
  }
  throw new Error('Unterminated JSON in model reply');
}

/** Keep only a safe, self-contained SVG. Rendered via <img> anyway, which never runs scripts. */
export function sanitizeSvg(text) {
  const m = String(text || '').match(/<svg[\s\S]*<\/svg>/i);
  if (!m) throw new Error('No SVG in model reply');
  let svg = m[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<image\b[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, '');
  if (!/xmlns=/.test(svg)) svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return svg;
}
