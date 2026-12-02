import { html, raw, $, sheet, debounce, haptic } from '../ui.js';
import { icon } from '../icons.js';
import { t, getLang, fmtMinutes } from '../i18n.js';
import { coverFor } from '../cover.js';
import { parseQueryRules } from '../shared/rules.js';
import { EMPTY_FILTERS } from '../shared/search.js';
import { pick } from '../shared/units.js';

const QUICK_DIETS = ['vegetarian', 'vegan'];

export function card(app, d) {
  const lang = getLang();
  const title = pick(d.t, lang);
  return html`<a class="card" href="#r-${d.id}">
    <div class="card-cover">${raw(coverFor(d, title, null, app.cfg.dataBase))}</div>
    <div class="card-body">
      <h3 class="card-title">${title}</h3>
      <div class="card-meta">
        ${d.tm ? html`<span>${icon('timer', { size: 14 })}${fmtMinutes(d.tm)}</span>` : ''}
        <span class="effort e${d.e}" title="${t('effort')}">${app.tax.effort.items[d.e]?.[lang] || ''}</span>
        ${d.sc ? html`<span class="mini-score">★ ${d.sc}</span>` : ''}
      </div>
      ${!d.l?.includes(lang) ? html`<span class="lang-pill">${d.l?.[0]?.toUpperCase() || ''}</span>` : ''}
    </div>
  </a>`;
}

function activeChips(app) {
  const lang = getLang();
  const f = app.filters;
  const chips = [];
  for (const dim of ['cuisine', 'course', 'main', 'diet']) for (const k of f[dim]) chips.push({ dim, k, label: app.tax[dim].items[k]?.[lang] || k });
  for (const k of f.exclude) chips.push({ dim: 'exclude', k, label: `− ${app.tax.main.items[k]?.[lang] || k}` });
  for (const k of f.excludeText) chips.push({ dim: 'excludeText', k, label: `− ${k}` });
  if (f.maxTime) chips.push({ dim: 'maxTime', k: f.maxTime, label: `≤ ${fmtMinutes(f.maxTime)}` });
  if (f.effortMax) chips.push({ dim: 'effortMax', k: f.effortMax, label: app.tax.effort.items[f.effortMax]?.[lang] });
  return chips;
}
const filterCount = (f) => ['cuisine', 'course', 'main', 'diet', 'exclude', 'excludeText'].reduce((n, d) => n + f[d].length, 0) + (f.maxTime ? 1 : 0) + (f.effortMax ? 1 : 0);

function chipRow(app) {
  const f = app.filters;
  const lang = getLang();
  const n = filterCount(f);
  return html`
    <button class="chip ${n ? 'on' : ''}" data-act="open-filters" aria-haspopup="dialog">${icon('filter', { size: 16 })}${t('filters')}${n ? html` <b>${n}</b>` : ''}</button>
    <button class="chip ${f.effortMax === 1 ? 'on' : ''}" aria-pressed="${String(f.effortMax === 1)}" data-act="quick" data-k="easy">${t('quickEasy')}</button>
    <button class="chip ${f.maxTime === 30 ? 'on' : ''}" aria-pressed="${String(f.maxTime === 30)}" data-act="quick" data-k="30">${t('quick30')}</button>
    ${QUICK_DIETS.map((k) => html`<button class="chip ${f.diet.includes(k) ? 'on' : ''}" aria-pressed="${String(f.diet.includes(k))}" data-act="quick" data-k="diet:${k}">${app.tax.diet.items[k][lang]}</button>`)}
    ${activeChips(app).filter((c) => !(c.dim === 'diet' && QUICK_DIETS.includes(c.k)) && !(c.dim === 'effortMax' && c.k === 1) && !(c.dim === 'maxTime' && c.k === 30))
      .map((c) => html`<button class="chip on removable" data-act="rm-filter" data-dim="${c.dim}" data-k="${c.k}">${c.label} ${icon('close', { size: 14 })}</button>`)}`;
}

function smartRow(app) {
  const s = app.smart;
  if (!app.smartOn) return '';
  if (!s || !app.q.trim()) return html`<p class="smart-hint">${icon('sparkle', { size: 16 })} ${t('smartHint')}</p>`;
  const lang = getLang();
  const engine = { rules: t('engineRules'), free: t('engineFree'), premium: t('enginePremium') }[s.engine] || s.engine;
  const explain = Array.isArray(s.explain)
    ? s.explain.map((x) => (x.kind === 'facet' ? app.tax[x.dim]?.items[x.key]?.[lang]
      : x.kind === 'maxTime' ? `≤ ${fmtMinutes(x.value)}`
      : x.kind === 'effortMax' ? app.tax.effort.items[x.value]?.[lang]
      : x.kind === 'exclude' ? `− ${app.tax.main.items[x.key]?.[lang]}`
      : x.kind === 'excludeText' ? `− ${x.text}` : '')).filter(Boolean).join(' · ')
    : s.explain?.[lang] || '';
  return html`<div class="smart-row">
    <span class="understood">${icon('sparkle', { size: 16 })} ${t('understood')}</span>
    ${explain ? html`<span class="explain">${explain}</span>` : ''}
    ${s.keywords?.length ? html`<span class="kw">“${s.keywords.join(' ')}”</span>` : ''}
    <span class="engine ${s.engine}">${engine}</span>
    ${app.canSmartAi() && s.engine === 'rules' ? html`<button class="link-btn" data-act="smart-ai">${t('askAi')}</button>` : ''}
  </div>`;
}

function results(app) {
  const list = app.currentResults();
  const browsing = !app.q.trim() && !filterCount(app.filters) && !app.collection;
  const lang = getLang();
  const col = app.collection && app.collections.find((c) => c.id === app.collection);
  return html`
    ${col ? html`<section class="collection-head">
        <button class="chip on removable" data-act="clear-collection">${pick(col.title, lang)} ${icon('close', { size: 14 })}</button>
        <p>${pick(col.description, lang)}${app.isAdmin() ? html` <a class="icon-btn small" href="#col-${col.id}" aria-label="${t('editCollection')}">${icon('edit', { size: 18 })}</a>` : ''}</p></section>` : ''}
    ${browsing && app.collections.length ? html`<section class="shelf">
        <h2 class="section-title">${t('collections')}</h2>
        <div class="shelf-scroll">${app.collections.map((c) => collectionTile(app, c))}</div>
      </section>` : ''}
    <div class="results-bar">
      <h2 class="section-title">${browsing ? t('allRecipes') : t('results', list.length)}</h2>
      <label class="sort">${t('sort')}
        <select data-act="sort">${['relevance', 'score', 'time', 'new'].map((s) => html`<option value="${s}" ${app.sort === s ? 'selected' : ''}>${t('sort' + s[0].toUpperCase() + s.slice(1))}</option>`)}</select>
      </label>
    </div>
    ${list.length ? html`<div class="grid">${list.map((d) => card(app, d))}</div>` : html`<p class="empty">${t('noResults')}</p>`}`;
}

export function collectionTile(app, c) {
  const lang = getLang();
  const docs = c.recipeIds.map((id) => app.byId.get(id)).filter(Boolean).slice(0, 3);
  return html`<a class="tile" href="#c-${c.id}">
    <div class="tile-stack">${docs.map((d) => raw(coverFor(d, pick(d.t, lang), null, app.cfg.dataBase)))}</div>
    <strong>${pick(c.title, lang)}</strong>
    <span>${t('results', c.recipeIds.length)}</span>
  </a>`;
}

export function render(app) {
  return html`<div class="home">
    <header class="hero">
      <h1>${t('heroTitle')}</h1>
      <p class="lede">${t('tagline')}${app.isAdmin() ? html` <a class="icon-btn small" href="#texts" aria-label="${t('siteTexts')}">${icon('edit', { size: 18 })}</a>` : ''}</p>
    </header>
    <form class="searchbar" role="search">
      ${icon('search')}
      <input id="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="${t('searchPh')}" value="${app.q}" aria-label="${t('searchPh')}">
      <button type="button" class="smart-toggle ${app.smartOn ? 'on' : ''}" data-act="smart-toggle" aria-pressed="${String(app.smartOn)}" title="${t('smart')}">${icon('sparkle', { size: 20 })}<span>${t('smart')}</span></button>
    </form>
    <div class="chips" id="chips">${chipRow(app)}</div>
    <div id="smart">${smartRow(app)}</div>
    <div id="results">${results(app)}</div>
  </div>`;
}

export function mount(app, root) {
  const q = $('#q', root);
  const refresh = () => {
    $('#chips', root).innerHTML = chipRow(app).s;
    $('#smart', root).innerHTML = smartRow(app).s;
    $('#results', root).innerHTML = results(app).s;
  };
  app.refreshHome = refresh;
  const runRules = () => {
    app.smart = app.q.trim() ? parseQueryRules(app.q, app.tax) : null;
  };
  const onType = debounce(() => {
    if (q.value === app.q) return; // already handled (e.g. Enter beat the debounce) — keep any AI result
    app.q = q.value;
    if (app.smartOn) runRules();
    refresh();
  }, 120);
  q.addEventListener('input', onType);
  root.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    q.blur(); // closes the mobile keyboard
    app.q = q.value;
    if (app.smartOn) runRules();
    refresh();
    if (app.smartOn && app.canSmartAi() && app.q.trim()) app.smartAi();
  });
  app.on('smart-toggle', () => { app.smartOn = !app.smartOn; app.savePref('smart', app.smartOn); runRules(); haptic(); app.render(); });
  app.on('smart-ai', () => app.smartAi());
  app.on('sort', (el) => { app.sort = el.value; refresh(); });
  app.on('clear-collection', () => { app.collection = null; location.hash = ''; });
  app.on('quick', (el) => {
    const f = app.filters, k = el.dataset.k;
    if (k === 'easy') f.effortMax = f.effortMax === 1 ? null : 1;
    else if (k === '30') f.maxTime = f.maxTime === 30 ? null : 30;
    else if (k.startsWith('diet:')) toggle(f.diet, k.slice(5));
    haptic(); refresh();
  });
  app.on('rm-filter', (el) => {
    const { dim, k } = el.dataset, f = app.filters;
    if (dim === 'maxTime' || dim === 'effortMax') f[dim] = null;
    else f[dim] = f[dim].filter((x) => String(x) !== k);
    refresh();
  });
  app.on('open-filters', () => openFilters(app, refresh));
}

function toggle(arr, k) { const i = arr.indexOf(k); if (i >= 0) arr.splice(i, 1); else arr.push(k); }

function openFilters(app, refresh) {
  const lang = getLang();
  const body = () => {
    const facets = app.search.facets(app.effectiveQuery(), app.effectiveFilters());
    const f = app.filters;
    return html`<h2 class="sheet-title">${t('filters')}</h2>
      ${['course', 'cuisine', 'main', 'diet'].map((dim) => html`<fieldset class="facet"><legend>${app.tax[dim].label[lang]}</legend>
        <div class="chip-wrap">${Object.entries(app.tax[dim].items).map(([k, it]) => {
          const n = facets[dim][k] || 0;
          const on = f[dim].includes(k);
          return n || on ? html`<button class="chip ${on ? 'on' : ''}" data-f="${dim}" data-k="${k}">${it[lang]} <small>${n}</small></button>` : '';
        })}</div></fieldset>`)}
      <fieldset class="facet"><legend>${t('effort')}</legend><div class="seg">
        ${[null, 1, 2, 3].map((e) => html`<button class="${f.effortMax === e ? 'on' : ''}" data-f="effortMax" data-k="${e ?? ''}">${e ? app.tax.effort.items[e][lang] + (e < 3 ? '+' : '') : t('any')}</button>`)}
      </div></fieldset>
      <fieldset class="facet"><legend>${t('maxTime')}</legend><div class="seg">
        ${[null, 15, 30, 60, 120].map((m) => html`<button class="${f.maxTime === m ? 'on' : ''}" data-f="maxTime" data-k="${m ?? ''}">${m ? '≤ ' + fmtMinutes(m) : t('any')}</button>`)}
      </div></fieldset>
      <div class="sheet-actions"><button class="btn ghost" data-f="clear">${t('clear')}</button><button class="btn primary" data-close>${t('showResults', app.currentResults().length)}</button></div>`;
  };
  const s = sheet(body(), { label: t('filters'), onClose: () => { refresh(); $('[data-act="open-filters"]')?.focus(); } });
  s.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    const { f: dim, k } = b.dataset;
    if (dim === 'clear') { const keepQ = app.q; Object.assign(app.filters, EMPTY_FILTERS()); app.q = keepQ; }
    else if (dim === 'effortMax' || dim === 'maxTime') app.filters[dim] = k ? Number(k) : null;
    else toggle(app.filters[dim], k);
    haptic();
    s.body.innerHTML = body().s;
  });
}
