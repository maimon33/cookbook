// Admin collection editor: names, descriptions, and an ordered recipe list with search-to-add.
import { html, $, toast, confirmSheet } from '../ui.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { pick } from '../shared/units.js';
import { slugify } from '../shared/text.js';

export function load(app, id) {
  const c = app.collections.find((x) => x.id === id);
  app.colDraft = structuredClone(c || { id: '', title: {}, description: {}, recipeIds: [] });
}

export function render(app, id) {
  if (!app.isAdmin()) return html`<section class="page"><p class="empty">${t('adminsOnly')}</p></section>`;
  const c = app.colDraft;
  const lang = getLang();
  const name = (rid) => pick(app.byId.get(rid)?.t, lang) || rid;
  return html`<form class="page col-edit" id="col-form" novalidate>
    <h1>${id === 'new' ? t('newCollection') : t('editCollection')}</h1>
    <label>${t('colTitleHe')}<input name="title.he" dir="rtl" value="${c.title.he || ''}" required></label>
    <label>${t('colTitleEn')}<input name="title.en" dir="ltr" value="${c.title.en || ''}"></label>
    <label>${t('colDescHe')}<textarea name="description.he" dir="rtl" rows="2">${c.description.he || ''}</textarea></label>
    <label>${t('colDescEn')}<textarea name="description.en" dir="ltr" rows="2">${c.description.en || ''}</textarea></label>
    <h2 class="section-title">${t('colRecipes')} <small class="muted">(${c.recipeIds.length})</small></h2>
    ${c.recipeIds.length ? html`<ol class="col-list">${c.recipeIds.map((rid, i) => html`<li>
      <a href="#r-${rid}">${name(rid)}</a>
      <span class="row">
        <button type="button" class="icon-btn small" data-act="col-move" data-i="${i}" data-d="-1" aria-label="${t('moveUp')}: ${name(rid)}" ${i === 0 ? 'disabled' : ''}>${icon('up', { size: 18 })}</button>
        <button type="button" class="icon-btn small" data-act="col-move" data-i="${i}" data-d="1" aria-label="${t('moveDown')}: ${name(rid)}" ${i === c.recipeIds.length - 1 ? 'disabled' : ''}>${icon('down', { size: 18 })}</button>
        <button type="button" class="icon-btn small" data-act="col-rm" data-i="${i}" aria-label="${t('remove')}: ${name(rid)}">${icon('close', { size: 18 })}</button>
      </span></li>`)}</ol>` : html`<p class="muted">${t('colEmpty')}</p>`}
    <h2 class="section-title">${t('addRecipes')}</h2>
    <input type="search" id="col-find" placeholder="${t('findRecipe')}" aria-label="${t('findRecipe')}">
    <ul class="plain col-found" id="col-found" aria-live="polite"></ul>
    <div class="row between">
      ${id === 'new' ? html`<span></span>` : html`<button type="button" class="btn ghost danger" data-act="col-del">${icon('trash', { size: 18 })} ${t('del')}</button>`}
      <button type="submit" class="btn primary">${t('save')}</button>
    </div>
  </form>`;
}

export function mount(app, root, id) {
  const form = $('#col-form', root);
  if (!form) return;
  const c = app.colDraft;
  const lang = getLang();
  const sync = () => {
    for (const k of ['title', 'description']) c[k] = { he: form.elements[`${k}.he`].value.trim(), en: form.elements[`${k}.en`].value.trim() };
  };
  const rerender = () => { sync(); app.render(); };
  const find = $('#col-find', root);
  const found = $('#col-found', root);
  const showFound = () => {
    const q = find.value.trim().toLowerCase();
    const hits = q ? app.entries.filter((e) => !c.recipeIds.includes(e.id) && [e.t?.he, e.t?.en].some((s) => s?.toLowerCase().includes(q))).slice(0, 8) : [];
    found.innerHTML = html`${hits.map((e) => html`<li class="row between"><span>${pick(e.t, lang)}</span>
      <button type="button" class="btn small" data-act="col-add" data-id="${e.id}">${icon('plus', { size: 16 })} ${t('accept')}</button></li>`)}`.s;
  };
  find.addEventListener('input', showFound);
  app.on('col-add', (el) => { c.recipeIds.push(el.dataset.id); const q = find.value; rerender(); const f = $('#col-find'); f.value = q; f.focus(); f.dispatchEvent(new Event('input')); });
  app.on('col-rm', (el) => { c.recipeIds.splice(Number(el.dataset.i), 1); rerender(); });
  app.on('col-move', (el) => {
    const i = Number(el.dataset.i), j = i + Number(el.dataset.d);
    [c.recipeIds[i], c.recipeIds[j]] = [c.recipeIds[j], c.recipeIds[i]];
    rerender();
    $(`[data-act="col-move"][data-i="${j}"][data-d="${el.dataset.d}"]`)?.focus();
  });
  app.on('col-del', async () => {
    if (!(await confirmSheet(t('confirmDelCol'), t('del'), t('cancel')))) return;
    await save(app, app.collections.filter((x) => x.id !== id), '#admin');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    sync();
    if (!c.title.he && !c.title.en) return form.elements['title.he'].reportValidity();
    if (id === 'new') {
      const base = slugify(c.title.en || c.title.he);
      let n = 2;
      c.id = base;
      while (app.collections.some((x) => x.id === c.id)) c.id = `${base}-${n++}`;
    }
    const list = id === 'new' ? [...app.collections, c] : app.collections.map((x) => (x.id === id ? c : x));
    await save(app, list, `#c-${c.id}`);
  });
}

async function save(app, list, next) {
  try {
    const { collections } = await app.api.saveCollections(list);
    app.collections = collections;
    toast(t('saved'));
    location.hash = next;
  } catch (e) { toast(e.message, 'error'); }
}
