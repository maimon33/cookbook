// Admin site-texts editor: every UI string in both languages; empty field = built-in default.
import { html, toast } from '../ui.js';
import { t, textKeys, defaultText, setTexts } from '../i18n.js';
import { LANGS } from '../shared/recipe.js';

export function render(app) {
  if (!app.isAdmin()) return html`<section class="page"><p class="empty">${t('adminsOnly')}</p></section>`;
  const cur = app.texts || {};
  return html`<section class="page texts-admin">
    <h1>${t('siteTexts')}</h1>
    <p class="help">${t('siteTextsHelp')}</p>
    <input id="tx-q" type="search" autocomplete="off" placeholder="${t('textsSearch')}" aria-label="${t('textsSearch')}">
    <form id="tx-form" class="card-box">
      <ul class="plain tx-list">${textKeys().map((k) => html`<li class="tx-row" data-key="${k}">
        <small class="muted">${k}</small>
        ${LANGS.map((l) => html`<textarea name="${l}.${k}" rows="1" dir="${l === 'he' ? 'rtl' : 'ltr'}" aria-label="${k} (${l})" placeholder="${defaultText(l, k)}">${cur[l]?.[k] || ''}</textarea>`)}
      </li>`)}</ul>
      <div class="sheet-actions"><button class="btn primary" type="submit">${t('save')}</button></div>
    </form>
  </section>`;
}

export function mount(app, root) {
  const form = root.querySelector('#tx-form');
  if (!form) return;
  root.querySelector('#tx-q').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    for (const li of form.querySelectorAll('.tx-row')) li.hidden = !!q && !li.textContent.toLowerCase().includes(q)
      && ![...li.querySelectorAll('textarea')].some((x) => `${x.value} ${x.placeholder}`.toLowerCase().includes(q));
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = Object.fromEntries(LANGS.map((l) => [l, {}]));
    for (const x of form.querySelectorAll('textarea')) {
      const [l, k] = x.name.split('.');
      if (x.value.trim()) out[l][k] = x.value.trim();
    }
    try {
      const { texts } = await app.api.saveTexts(out);
      app.texts = texts;
      setTexts(texts);
      toast(t('saved'));
      app.render();
    } catch (err) { toast(err.message, 'error'); }
  });
}
