import { html } from '../ui.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { pick } from '../shared/units.js';
import { collectionTile } from './home.js';

export function render(app) {
  const lang = getLang();
  return html`<section class="page">
    <h1>${t('collections')}</h1>
    ${app.collections.length ? html`<div class="tiles">${app.collections.map((c) => html`<div class="tile-wrap">${collectionTile(app, c)}<p class="muted">${pick(c.description, lang)}${app.isAdmin() ? html` <a class="icon-btn small" href="#col-${c.id}" aria-label="${t('editCollection')}: ${pick(c.title, lang)}">${icon('edit', { size: 18 })}</a>` : ''}</p></div>`)}</div>`
      : html`<p class="empty">${t('noCollections')}</p>`}
  </section>`;
}
