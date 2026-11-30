// Recipe editor: write ingredients/steps naturally, one per line, per language.
import { html, $, $$, toast } from '../ui.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { formatItem, parseIngredientLine, pick } from '../shared/units.js';
import { LANGS } from '../shared/recipe.js';

const ingLines = (r, l) => (r.ingredients || []).flatMap((sec) => [
  ...(sec.title ? [`# ${sec.title[l] || sec.title.he || sec.title.en || ''}`] : []),
  ...sec.items.map((it) => { const f = formatItem(it, l); return [f.qty, f.unit, it.n?.[l] || ''].filter(Boolean).join(' '); }),
]).join('\n');
const stepLines = (r, l) => (r.steps || []).map((s) => (s.text?.[l] || '').replace(/\n/g, ' ')).join('\n');

function detectTimer(text) {
  const m = String(text).match(/(\d+(?:[.,]\d+)?)\s*(?:-|–|עד)?\s*(?:\d+\s*)?(דקות|דקה|דק׳|minutes?|mins?|שעות|שעה|hours?)/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  return Math.round(/שע|hour/i.test(m[2]) ? n * 3600 : n * 60);
}

/** Rebuild ingredients from the he/en textareas. Hebrew (or the first non-empty) lines carry quantities. */
export function parseIngredientText(byLang) {
  const primary = byLang.he?.trim() ? 'he' : 'en';
  const lines = Object.fromEntries(LANGS.map((l) => [l, (byLang[l] || '').split('\n').map((s) => s.trim()).filter(Boolean)]));
  const sections = [];
  let cur = { items: [] };
  lines[primary].forEach((line, i) => {
    if (line.startsWith('#')) {
      if (cur.items.length || cur.title) sections.push(cur);
      cur = { title: Object.fromEntries(LANGS.map((l) => [l, (lines[l][i] || '').replace(/^#\s*/, '')]).filter(([, v]) => v)), items: [] };
      return;
    }
    const p = parseIngredientLine(line);
    const n = { [primary]: p.n };
    for (const l of LANGS) if (l !== primary && lines[l][i] && !lines[l][i].startsWith('#')) n[l] = parseIngredientLine(lines[l][i]).n;
    cur.items.push({ q: p.q, q2: p.q2, u: p.u, n });
  });
  if (cur.items.length) sections.push(cur);
  const mismatch = LANGS.some((l) => lines[l].length && lines[l].length !== lines[primary].length);
  return { sections, mismatch };
}

export function parseStepText(byLang, prevSteps = []) {
  const primary = byLang.he?.trim() ? 'he' : 'en';
  const lines = Object.fromEntries(LANGS.map((l) => [l, (byLang[l] || '').split('\n').map((s) => s.trim()).filter(Boolean)]));
  return lines[primary].map((line, i) => {
    const text = { [primary]: line };
    for (const l of LANGS) if (l !== primary && lines[l][i]) text[l] = lines[l][i];
    const prev = prevSteps[i];
    const same = prev && prev.text?.[primary] === line;
    return { text, timer: same ? prev.timer ?? null : detectTimer(line) ?? detectTimer(text.en || ''), uses: same ? prev.uses : undefined };
  });
}

export function render(app, id) {
  const r = app.draft;
  if (!r) return html`<div class="loading-page"><div class="spinner"></div></div>`;
  const lang = getLang();
  const tax = app.tax;
  const picker = (dim, multi) => html`<fieldset class="facet"><legend>${tax[dim].label[lang]}</legend><div class="chip-wrap">
    ${Object.entries(tax[dim].items).map(([k, it]) => {
      const on = multi ? (r[dim] || []).includes(k) : r[dim] === k;
      return html`<button type="button" class="chip ${on ? 'on' : ''}" data-pick="${dim}" data-multi="${multi ? 1 : ''}" data-k="${k}">${it[lang]}</button>`;
    })}</div></fieldset>`;
  return html`<form class="editor" id="editor" novalidate>
    <div class="appbar solid">
      <button type="button" class="icon-btn" data-act="back" aria-label="${t('back')}">${icon('close')}</button>
      <span class="appbar-title show">${id === 'new' ? t('newRecipe') : t('editRecipe')}</span>
      <button type="submit" class="btn primary small">${t('save')}</button>
    </div>
    ${app.draftErrors?.length ? html`<div class="notice error">${t('invalid')} ${app.draftErrors.join(' · ')}</div>` : ''}
    <label>${t('titleHe')}<input name="title.he" dir="rtl" value="${r.title?.he || ''}" required></label>
    <label>${t('titleEn')}<input name="title.en" dir="ltr" value="${r.title?.en || ''}"></label>
    <label>${t('summaryHe')}<textarea name="summary.he" dir="rtl" rows="2">${r.summary?.he || ''}</textarea></label>
    <label>${t('summaryEn')}<textarea name="summary.en" dir="ltr" rows="2">${r.summary?.en || ''}</textarea></label>
    <div class="row3">
      <label>${t('prep')}<input name="time.prep" inputmode="numeric" value="${r.time?.prep ?? ''}"></label>
      <label>${t('cookTime')}<input name="time.cook" inputmode="numeric" value="${r.time?.cook ?? ''}"></label>
      <label>${t('servings')}<input name="servings" inputmode="numeric" value="${r.servings ?? 4}"></label>
    </div>
    <fieldset class="facet"><legend>${t('effort')}</legend><div class="seg">
      ${[1, 2, 3].map((e) => html`<button type="button" class="${r.effort === e ? 'on' : ''}" data-pick="effort" data-k="${e}">${tax.effort.items[e][lang]}</button>`)}
    </div></fieldset>
    ${picker('course', false)}${picker('cuisine', false)}${picker('main', true)}${picker('diet', true)}
    <label>${t('tagsHe')}<input name="tags.he" dir="rtl" value="${(r.tags?.he || []).join(', ')}"></label>
    <label>${t('tagsEn')}<input name="tags.en" dir="ltr" value="${(r.tags?.en || []).join(', ')}"></label>
    <p class="help">${t('ingHelp')}</p>
    <label>${t('ingHe')}<textarea name="ing.he" dir="rtl" rows="8">${ingLines(r, 'he')}</textarea></label>
    <label>${t('ingEn')}<textarea name="ing.en" dir="ltr" rows="8">${ingLines(r, 'en')}</textarea></label>
    <label>${t('stepsHe')}<textarea name="steps.he" dir="rtl" rows="8">${stepLines(r, 'he')}</textarea></label>
    <label>${t('stepsEn')}<textarea name="steps.en" dir="ltr" rows="8">${stepLines(r, 'en')}</textarea></label>
    <label>${t('sourceUrl')}<input name="source.url" dir="ltr" inputmode="url" value="${r.source?.url || ''}"></label>
    <details class="advanced"><summary>${t('advanced')}</summary>
      <textarea name="json" dir="ltr" rows="14" spellcheck="false">${JSON.stringify(r, null, 2)}</textarea>
      <button type="button" class="btn small" data-act="apply-json">${t('applyJson')}</button>
    </details>
    <button type="submit" class="btn primary wide">${t('save')}</button>
  </form>`;
}

export async function load(app, id) {
  if (id === 'new') { if (!app.draft) app.draft = { title: {}, summary: {}, ingredients: [], steps: [], servings: 4, effort: 1, main: [], diet: [] }; return; }
  if (app.draft?.id === id) return;
  app.draft = structuredClone(app.recipe?.id === id ? app.recipe : await app.api.getRecipe(id));
  app.draftErrors = [];
}

function collect(app, form) {
  const r = structuredClone(app.draft);
  const val = (n) => form.elements[n]?.value ?? '';
  r.title = { he: val('title.he').trim(), en: val('title.en').trim() };
  r.summary = { he: val('summary.he').trim(), en: val('summary.en').trim() };
  r.time = { prep: Number(val('time.prep')) || 0, cook: Number(val('time.cook')) || 0 };
  delete r.time.total;
  r.servings = Number(val('servings')) || 4;
  const tagList = (n) => [...new Set(val(n).split(/[,،\n]/).map((x) => x.trim()).filter(Boolean))];
  r.tags = { he: tagList('tags.he'), en: tagList('tags.en') };
  const ing = parseIngredientText({ he: val('ing.he'), en: val('ing.en') });
  r.ingredients = ing.sections;
  r.steps = parseStepText({ he: val('steps.he'), en: val('steps.en') }, app.draft.steps);
  r.source = val('source.url') ? { ...(r.source || {}), url: val('source.url').trim() } : r.source;
  return { r, mismatch: ing.mismatch };
}

export function mount(app, root, id) {
  const form = $('#editor', root);
  if (!form) return;
  app.on('back', () => { app.draft = null; history.length > 1 ? history.back() : (location.hash = ''); });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    const { pick: dim, k, multi } = b.dataset;
    Object.assign(app.draft, collect(app, form).r);
    if (dim === 'effort') { app.draft.effort = Number(k); $$('[data-pick="effort"]', form).forEach((x) => x.classList.toggle('on', x === b)); return; }
    if (multi) { const arr = app.draft[dim] || (app.draft[dim] = []); const i = arr.indexOf(k); i >= 0 ? arr.splice(i, 1) : arr.push(k); b.classList.toggle('on'); }
    else { app.draft[dim] = app.draft[dim] === k ? null : k; $$(`[data-pick="${dim}"]`, form).forEach((x) => x.classList.toggle('on', x === b && app.draft[dim] === k)); }
  });
  app.on('apply-json', () => {
    try { app.draft = JSON.parse(form.elements.json.value); app.render(); } catch (e) { toast(e.message, 'error'); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { r, mismatch } = collect(app, form);
    if (mismatch) toast(t('mismatch'));
    try {
      const res = await app.api.saveRecipe(r);
      app.upsertEntry(res.recipe);
      app.recipe = res.recipe;
      app.view = { tab: 'ing', servings: res.recipe.servings, checked: new Set(), doneSteps: new Set() };
      app.draft = null; app.draftErrors = [];
      toast(t('saved'));
      location.hash = `r-${res.recipe.id}`;
    } catch (err) {
      app.draft = r;
      app.draftErrors = err.details || [err.message];
      app.render();
      root.scrollTo?.(0, 0); window.scrollTo(0, 0);
    }
  });
}

export const titleOf = (r) => pick(r?.title, getLang());
