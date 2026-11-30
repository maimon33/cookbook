// Admin tag manager: every tag with its recipe count; rename (or merge into an existing tag) and delete across all recipes.
import { html, toast, confirmSheet } from '../ui.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { LANGS } from '../shared/recipe.js';

export function render(app) {
  if (!app.isAdmin()) return html`<section class="page"><p class="empty">${t('adminsOnly')}</p></section>`;
  const list = app.tagList;
  return html`<section class="page tags-admin">
    <h1>${t('manageTags')}</h1>
    <p class="help">${t('tagsHelp')}</p>
    ${!list ? html`<div class="spinner"></div>` : LANGS.map((lang) => {
      const rows = list.filter((x) => x.lang === lang);
      return html`<h2 class="section-title">${t('langName')[lang]}</h2>
      <div class="card-box">${rows.length ? html`<ul class="plain tag-list">${rows.map((x) => html`<li>
        <form class="tag-row" data-lang="${lang}" data-tag="${x.tag}">
          <input name="to" value="${x.tag}" dir="${lang === 'he' ? 'rtl' : 'ltr'}" aria-label="${t('rename')}: ${x.tag}" list="tags-${lang}">
          <span class="badge">${x.count}</span>
          <button class="btn small ghost" type="submit">${t('rename')}</button>
          <button class="icon-btn small" type="button" data-act="del-tag" aria-label="${t('del')}: ${x.tag}">${icon('trash', { size: 18 })}</button>
        </form></li>`)}</ul>
        <datalist id="tags-${lang}">${rows.map((x) => html`<option value="${x.tag}"></option>`)}</datalist>` : html`<p class="muted">${t('noTags')}</p>`}</div>`;
    })}
  </section>`;
}

export async function load(app) {
  try { app.tagList = (await app.api.tags()).tags; } catch (e) { toast(e.message, 'error'); app.tagList = []; }
}

export function mount(app, root) {
  const apply = async (lang, from, to) => {
    try {
      const { changed } = await app.api.retag(lang, from, to);
      const { index } = await app.api.reindex();
      if (index) app.setIndex(index.recipes);
      if (app.recipe && changed.includes(app.recipe.id)) app.recipe = null;
      toast(t('tagsUpdated', changed.length));
      await load(app);
      app.render();
    } catch (e) { toast(e.message, 'error'); }
  };
  root.querySelector('.tags-admin')?.addEventListener('submit', (e) => {
    const f = e.target.closest('.tag-row');
    if (!f) return;
    e.preventDefault();
    const to = f.elements.to.value.trim();
    if (to && to !== f.dataset.tag) apply(f.dataset.lang, f.dataset.tag, to);
  });
  app.on('del-tag', async (el) => {
    const f = el.closest('.tag-row');
    const n = app.tagList.find((x) => x.lang === f.dataset.lang && x.tag === f.dataset.tag)?.count || 0;
    if (await confirmSheet(t('confirmDelTag', f.dataset.tag, n), t('del'), t('cancel'))) apply(f.dataset.lang, f.dataset.tag, '');
  });
}
