import { html } from '../ui.js';
import { t, getLang } from '../i18n.js';
import { pick } from '../shared/units.js';
import { collectionTile } from './home.js';

export function render(app) {
  const lang = getLang();
  return html`<section class="page">
    <h1>${t('collections')}</h1>
    ${app.collections.length ? html`<div class="tiles">${app.collections.map((c) => html`<div class="tile-wrap">${collectionTile(app, c)}<p class="muted">${pick(c.description, lang)}</p></div>`)}</div>`
      : html`<p class="empty">${t('noCollections')}</p>`}
  </section>`;
}
