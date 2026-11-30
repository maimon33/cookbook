import { html, $, toast } from '../ui.js';
import { pick } from '../shared/units.js';
import { slugify } from '../shared/text.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { tierToggle } from './recipe.js';

export function render(app) {
  const demo = app.cfg.mode === 'demo';
  return html`<section class="page import">
    <h1>${t('importTitle')}</h1>
    <p class="muted">${t('importIntro')}</p>
    <form id="import-form" novalidate>
      <label>${t('importUrl')}
        <input name="url" type="url" dir="ltr" inputmode="url" placeholder="${t('importUrlPh')}" ${demo ? 'disabled' : ''}>
      </label>
      ${demo ? html`<p class="help">${t('importNoUrlDemo')}</p>` : ''}
      <label>${t('importText')}
        <textarea name="text" rows="10" placeholder="${t('importTextPh')}"></textarea>
      </label>
      <div class="row between"><span class="muted">${t('tier')}: ${tierToggle(app)}</span>
        <button class="btn primary" type="submit">${icon('wand', { size: 18 })} ${t('importGo')}</button></div>
    </form>
    ${demo ? '' : html`<h2 class="section-title">${t('siteImport')}</h2>
    <p class="help">${t('siteImportHelp')}</p>
    <form id="site-form" novalidate>
      <label>${t('siteUrl')}<input name="url" type="url" dir="ltr" inputmode="url" placeholder="https://" required></label>
      <button class="btn" type="submit">${icon('search', { size: 18 })} ${t('findRecipes')}</button>
    </form>
    <div id="site-results" aria-live="polite"></div>`}
    <div class="divider"><span>${t('or')}</span></div>
    <a class="btn ghost wide" href="#new">${icon('edit', { size: 18 })} ${t('newRecipe')}</a>
  </section>`;
}

export function mount(app, root) {
  const form = $('#import-form', root);
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tier]');
    if (!b) return;
    e.preventDefault();
    app.prefs.tier = b.dataset.tier;
    app.savePref('tier', app.prefs.tier);
    form.querySelectorAll('[data-tier]').forEach((x) => x.classList.toggle('on', x === b));
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = form.elements.url.value.trim();
    const text = form.elements.text.value.trim();
    if (!url && !text) return toast(t('importEmpty'), 'error');
    const busy = app.busy(t('aiWorking'));
    try {
      const out = await app.api.ai('import', { url: url || undefined, text: text || undefined, tier: app.prefs.tier });
      busy();
      app.draft = out.recipe;
      delete app.draft.id; // new recipe: id comes from the title on save
      app.draftErrors = out.errors || [];
      location.hash = 'new';
    } catch (err) {
      busy();
      toast(err.code === 'demo-no-url' ? t('importNoUrlDemo') : `${t('aiFailed')}: ${err.message}`, 'error');
    }
  });
  $('#site-form', root)?.addEventListener('submit', (e) => { e.preventDefault(); findSite(app, root, e.target); });
}

async function findSite(app, root, form) {
  const url = form.elements.url.value.trim();
  if (!form.elements.url.checkValidity() || !url) return form.elements.url.reportValidity();
  const box = $('#site-results', root);
  const busy = app.busy(t('findRecipes'));
  let pages;
  try { pages = (await app.api.crawl(url)).pages; } catch (err) { busy(); return toast(err.message, 'error'); }
  busy();
  if (!pages.length) { box.innerHTML = html`<p class="muted">${t('noPagesFound')}</p>`.s; return; }
  const host = new URL(url).hostname.replace(/^www\./, '');
  const lang = getLang();
  box.innerHTML = html`<form id="site-pick" class="card-box">
    <p>${t('foundN', pages.length)}</p>
    <ul class="plain">${pages.map((p, i) => html`<li><label class="check">
      <input type="checkbox" name="p" value="${i}" ${p.structured ? 'checked' : ''}>
      <span>${p.title} <span class="badge ${p.structured ? 'ok' : ''}">${p.structured ? t('structured') : t('needsAi')}</span><br><small class="muted" dir="ltr">${p.url}</small></span>
    </label></li>`)}</ul>
    <label>${t('batchTags')}<input name="tags" value="${host}"></label>
    <label>${t('addToCollection')}<select name="col"><option value="">${t('noCollection')}</option>${app.collections.map((c) => html`<option value="${c.id}">${pick(c.title, lang)}</option>`)}</select></label>
    <label>${t('orNewCollection')}<input name="newcol"></label>
    <button class="btn primary" type="submit">${icon('download', { size: 18 })} ${t('importSelected')}</button>
  </form>`.s;
  $('#site-pick', box).addEventListener('submit', (e) => { e.preventDefault(); importPages(app, e.target, pages, host); });
}

async function importPages(app, form, pages, host) {
  const picked = new FormData(form).getAll('p').map((i) => pages[Number(i)]);
  if (!picked.length) return toast(t('nothingToDo'));
  const tags = form.elements.tags.value.split(',').map((x) => x.trim()).filter(Boolean);
  const busy = app.busy(t('progress', 0, picked.length));
  const ids = [];
  let fail = 0;
  for (const [i, p] of picked.entries()) {
    try {
      const { recipe, errors } = await app.api.ai('import', { url: p.url, tier: app.prefs.tier });
      if (errors?.length) throw new Error(errors.join(', '));
      delete recipe.id;
      recipe.tags = { ...recipe.tags, he: [...new Set([...(recipe.tags?.he || []), ...tags])] };
      const saved = (await app.api.saveRecipe(recipe)).recipe;
      app.upsertEntry(saved);
      ids.push(saved.id);
    } catch (err) { fail++; console.warn(`[site import] ${p.url}: ${err.message}`); }
    $('.busy p').textContent = t('progress', i + 1, picked.length);
  }
  busy();
  const newName = form.elements.newcol.value.trim();
  let colId = form.elements.col.value;
  if (ids.length && (newName || colId)) {
    let list;
    if (newName) {
      const base = slugify(newName);
      let n = 2;
      colId = base;
      while (app.collections.some((c) => c.id === colId)) colId = `${base}-${n++}`;
      list = [...app.collections, { id: colId, title: { he: newName, en: '' }, description: { he: `מתכונים מ-${host}`, en: `Recipes from ${host}` }, recipeIds: ids }];
    } else {
      list = app.collections.map((c) => (c.id === colId ? { ...c, recipeIds: [...new Set([...c.recipeIds, ...ids])] } : c));
    }
    try { app.collections = (await app.api.saveCollections(list)).collections; } catch (err) { toast(err.message, 'error'); }
  }
  toast(t('doneCount', ids.length, fail), fail ? 'error' : 'info');
  if (ids.length) location.hash = colId ? `c-${colId}` : '';
}
