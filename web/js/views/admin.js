// Admin console: AI engine status, collections (manual + AI), tags, bulk AI enrich, index maintenance, data export.
import { html, $, toast, copyText, confirmSheet } from '../ui.js';
import { icon } from '../icons.js';
import { t, getLang } from '../i18n.js';
import { pick } from '../shared/units.js';
import { tierToggle, mediaOptions } from './recipe.js';
import { textPrice, imagePrice, usd } from '../shared/prices.js';

export const TABS = ['edit', 'ai', 'stats', 'data'];
const TAB_LABEL = { edit: 'tabEdit', ai: 'tabAi', stats: 'tabStats', data: 'data' };

export function render(app, tab = 'edit') {
  if (!app.isAdmin()) return html`<section class="page"><p class="empty">${t('adminsOnly')}</p></section>`;
  const body = { edit: editTab, ai: aiTab, stats: statsTab, data: dataTab }[tab] || editTab;
  return html`<section class="page admin">
    <h1>${t('admin')}</h1>
    <nav class="seg admin-tabs" aria-label="${t('adminSections')}">${TABS.map((k) => html`<a href="#admin/${k}" class="${k === tab ? 'on' : ''}" ${k === tab ? html`aria-current="page"` : ''}>${t(TAB_LABEL[k])}</a>`)}</nav>
    ${body(app)}
  </section>`;
}

function editTab(app) {
  const lang = getLang();
  return html`<h2 class="section-title">${t('collections')}</h2>
    <div class="card-box">
      <ul class="plain">${app.collections.map((c) => html`<li class="row between"><a href="#c-${c.id}">${pick(c.title, lang)} <small class="muted">(${c.recipeIds.length})</small></a>
        <span class="row"><a class="icon-btn small" href="#col-${c.id}" aria-label="${t('editCollection')}: ${pick(c.title, lang)}">${icon('edit', { size: 18 })}</a>
        <button class="icon-btn small" data-act="rm-col" data-id="${c.id}" aria-label="${t('del')}">${icon('trash', { size: 18 })}</button></span></li>`)}</ul>
      <a class="btn ghost" href="#col-new">${icon('plus', { size: 18 })} ${t('newCollection')}</a>
    </div>

    <h2 class="section-title">${t('tags')}</h2>
    <div class="card-box"><a class="btn ghost" href="#tags">${icon('edit', { size: 18 })} ${t('manageTags')}</a></div>

    <h2 class="section-title">${t('siteTexts')}</h2>
    <div class="card-box"><a class="btn ghost" href="#texts">${icon('edit', { size: 18 })} ${t('siteTexts')}</a></div>

    <h2 class="section-title">${t('newRecipe')}</h2>
    <div class="card-box"><a class="btn ghost" href="#new">${icon('plus', { size: 18 })} ${t('newRecipe')}</a></div>`;
}

function aiTab(app) {
  const st = app.aiStatus;
  const lang = getLang();
  const line = (label, s) => html`<li><span>${label}</span><span class="badge ${s?.configured ? 'ok' : 'off'}">${s?.configured ? t('configured') : t('notConfigured')}</span>${s?.model ? html`<small dir="ltr">${s.provider} · ${s.model}</small>` : ''}</li>`;
  return html`<h2 class="section-title">${t('aiStatus')}</h2>
    <div class="card-box">
      ${st ? html`<ul class="status">
        ${line(t('aiPremium'), st.premium)}
        ${line(t('aiFree'), st.free)}
        ${line(t('mediaAi'), { configured: !!st.media?.gemini?.length || st.media?.cloudflare, provider: st.media?.gemini?.length ? 'gemini' : 'cloudflare', model: st.media?.gemini?.join(' → ') || (st.media?.cloudflare ? 'workers-ai' : null) })}
        ${line(t('mediaStock'), { configured: !!st.media?.search, provider: 'unsplash', model: st.media?.search ? 'search' : null })}
        <li><span>${t('aiRules')}</span><span class="badge ok">${t('configured')}</span></li>
        <li><span>${t('publicAi')}</span><span class="badge">${t('viewersRulesOnly')}</span></li>
      </ul>` : html`<div class="spinner"></div>`}
      <p class="field"><span>${t('defaultTier')}</span>${tierToggle(app)}</p>
    </div>

    <h2 class="section-title">${t('suggestCollections')}</h2>
    <div class="card-box">
      <button class="btn ghost" data-act="suggest-cols">${icon('sparkle', { size: 18 })} ${t('suggestCollections')}</button>
      <div id="proposals"></div>
    </div>

    <h2 class="section-title">${t('enrichTitle')}</h2>
    <div class="card-box">
      <p class="help">${t('enrichHelp')}</p>
      ${st?.free?.configured || st?.premium?.configured ? html`<label>${t('enrichScope')}
        <select id="enrich-scope"><option value="">${t('allRecipes')}</option>${app.collections.map((c) => html`<option value="${c.id}">${pick(c.title, lang)}</option>`)}</select></label>
      <label class="check"><input type="checkbox" id="enrich-missing" checked> ${t('enrichOnlyMissing')}</label>
      <p class="muted small" id="enrich-est"></p>
      <button class="btn primary" data-act="enrich">${icon('wand', { size: 18 })} ${t('enrichGo')}</button>`
        : html`<p class="muted">${st ? t('enrichNoAi') : ''}</p>`}
    </div>

    <h2 class="section-title">${t('bulkMedia')}</h2>
    <div class="card-box" id="bulk-media">
      <p class="help">${t('bulkMediaHelp')}</p>
      <label>${t('enrichScope')}
        <select id="bm-scope"><option value="">${t('allRecipes')}</option>${app.collections.map((c) => html`<option value="${c.id}">${pick(c.title, lang)}</option>`)}</select></label>
      <label class="check"><input type="checkbox" id="bm-missing" checked> ${t('bmOnlyMissing')}</label>
      <label>${t('bmSource')}
        <select id="bm-source"><option value="">${t('bmPick')}</option>
          ${mediaOptions(st, true)}</select></label>
      <p class="muted small" id="bm-est"></p>
      <button class="btn primary" data-act="bm-run">${icon('sparkle', { size: 18 })} ${t('bmRun')}</button>
      <div id="bm-out" aria-live="polite"></div>
    </div>`;
}

const EV_TYPES = { view: 'view', edit: 'edit', ai: 'ai', media: 'image', error: 'error' };
const IMG_ACTION = { search: 'image.search', file: 'image.upload', url: 'image.url' };
const kTok = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const dur = (ms) => (ms == null ? '' : ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`);

/** Every event in one shape: who did which action to what, with model, tokens, cost and duration. Older events lack tokens/cost: cost is estimated. */
function describe(x) {
  const recipe = x.id ? `recipe/${x.id}` : '';
  const base = { ts: x.ts, who: x.by || (x.type === 'error' ? 'unknown' : 'anonymous'), ok: x.ok !== false && x.type !== 'error', error: x.error, ms: x.ms };
  if (x.type === 'view') return { ...base, action: 'view', resource: recipe };
  if (x.type === 'error') return { ...base, action: 'error', resource: `${x.method} ${x.path}` };
  if (x.type === 'ai') {
    return { ...base, action: `ai.${x.task}`, resource: recipe, model: [x.tier, x.model].filter(Boolean).join(' · '),
      tokens: x.tokensIn != null ? `${kTok(x.tokensIn)} → ${kTok(x.tokensOut)}` : '', cost: x.cost ?? (x.ok ? textPrice(x.model) : undefined) };
  }
  if (x.type === 'media') {
    return { ...base, action: IMG_ACTION[x.source] || 'image.generate', resource: `${recipe} (${x.slot})`,
      model: x.source === 'search' ? 'unsplash' : IMG_ACTION[x.source] ? '' : x.source?.replace(/^gemini:/, ''), cost: x.cost ?? (x.ok ? imagePrice(x.source) : undefined) };
  }
  const resource = x.id ? `${recipe}${x.score != null ? ` ★${x.score}` : ''}`
    : { collections: `collections (${x.n})`, texts: 'texts', reindex: `index (${x.n} recipes)`, crawl: `${x.url} (${x.n} pages)`, retag: `tag/${x.lang}: ${x.from} → ${x.to || '∅'} (${x.n})` }[x.action] || '';
  return { ...base, action: x.action, resource };
}

function statsTab(app) {
  const e = app.entries;
  const tile = (n, label) => html`<div class="stat"><b>${n}</b><span>${label}</span></div>`;
  const content = html`<h2 class="section-title">${t('contentStats')}</h2>
    <div class="stats">
      ${tile(e.length, t('statRecipes'))}${tile(app.collections.length, t('collections'))}
      ${tile(e.filter((x) => !x.img).length, t('statNoImage'))}${tile(e.filter((x) => !x.l?.includes('en')).length, t('statNoEnglish'))}
      ${tile(e.filter((x) => !x.sc).length, t('statUnrated'))}
    </div>`;
  if (app.cfg.mode === 'demo') return content;
  const a = app.adminStats;
  if (!a) return html`${content}<div class="spinner"></div>`;
  if (a.error) return html`${content}<p class="notice error">${a.error}</p>`;
  const { stats: s, events } = a;
  const ok = (type) => events.filter((x) => x.type === type && x.ok);
  const rows = events.map(describe);
  const cost = rows.reduce((n, r) => n + (r.cost || 0), 0);
  const count = (type) => events.filter((x) => x.type === type).length;
  const lang = getLang();
  const locale = lang === 'he' ? 'he-IL' : 'en-GB';
  const when = (ts) => new Date(ts).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
  const day = (ts) => new Date(ts).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const shown = rows.filter((r, i) => !app.logFilter || events[i].type === app.logFilter).reverse().slice(0, 300);
  const COLS = ['colTime', 'colWho', 'colAction', 'colResource', 'colModel', 'colTokens', 'colCost', 'colDuration', ''];
  const row = (r) => html`<tr class="${r.ok ? '' : 'bad'}"><td>${new Date(r.ts).toLocaleTimeString(locale, { timeStyle: 'short' })}</td>
    <td class="${r.who.includes('@') ? '' : 'muted'}">${r.who}</td><td><code>${r.action}</code></td><td><bdi>${r.resource || ''}</bdi></td><td>${r.model || ''}</td>
    <td>${r.tokens || ''}</td><td>${r.cost ? usd(r.cost) : ''}</td><td>${dur(r.ms)}</td><td aria-label="${r.ok ? 'ok' : 'failed'}">${r.ok ? '✓' : '✗'}</td></tr>
    ${r.error ? html`<tr class="bad err"><td></td><td colspan="8">${r.error}</td></tr>` : ''}`;
  const table = () => {
    let last = '';
    return html`<div class="log"><table dir="ltr"><thead><tr>${COLS.map((c) => html`<th>${c ? t(c) : ''}</th>`)}</tr></thead><tbody>
      ${shown.map((r) => { const d = day(r.ts); const head = d !== last ? html`<tr class="day"><th colspan="9">${d}</th></tr>` : ''; last = d; return html`${head}${row(r)}`; })}
    </tbody></table></div>`;
  };
  return html`${content}
    <h2 class="section-title">${t('usage7')}</h2>
    <div class="stats">
      ${tile(count('view'), t('usageViews'))}${tile(ok('ai').length, t('usageAi'))}${tile(ok('media').length, t('usageMedia'))}
      ${tile(count('edit'), t('usageEdits'))}${tile(count('error'), t('usageErrors'))}${tile(usd(cost) || '$0', t('usageCost'))}
    </div>

    <h2 class="section-title">${t('system')}</h2>
    <div class="card-box">
      <ul class="status">
        <li><span>${t('sysVersion')}</span><small dir="ltr">${s.version} · node ${s.node}</small></li>
        <li><span>${t('sysStorage')}</span><span class="badge">${s.storage}</span></li>
        <li><span>${t('sysUptime')}</span><span>${when(s.startedAt)}</span></li>
        <li><span>${t('sysMemory')}</span><span dir="ltr">${s.rssMb} MB</span></li>
        <li><span>${t('sysRequests')}</span><span>${s.requests}</span></li>
        <li><span>${t('sysErrors')}</span><span class="badge ${s.errors ? 'off' : 'ok'}">${s.errors}</span></li>
      </ul>
    </div>

    <h2 class="section-title">${t('eventLog')}</h2>
    <div class="card-box">
      <p class="help">${t('logsHelp')}</p>
      <div class="row gap wrap">
        <select data-act="log-filter" aria-label="${t('eventLog')}"><option value="">${t('logsAll')}</option>
          ${Object.entries(EV_TYPES).map(([k, label]) => html`<option value="${k}" ${app.logFilter === k ? 'selected' : ''}>${label} (${count(k)})</option>`)}</select>
        <button class="btn small ghost" data-act="log-refresh">${t('refresh')}</button>
      </div>
      ${shown.length ? table() : html`<p class="muted">${t('logsEmpty')}</p>`}
    </div>`;
}

function dataTab(app) {
  return html`<h2 class="section-title">${t('data')}</h2>
    <div class="card-box row gap wrap">
      <a class="btn ghost" href="#import">${icon('download', { size: 18 })} ${t('import')}</a>
      <button class="btn ghost" data-act="export">${t('exportData')}</button>
      <button class="btn ghost" data-act="reindex">${t('reindex')}</button>
      ${app.cfg.mode === 'demo' ? html`<button class="btn ghost danger" data-act="reset-demo">${t('resetDemo')}</button>` : ''}
    </div>`;
}

export async function load(app, tab) {
  if (!app.aiStatus) app.api.aiStatus().then((s) => { app.aiStatus = s; if (app.route.name === 'admin') app.render(); }).catch(() => {});
  if (tab === 'stats' && app.cfg.mode !== 'demo') loadStats(app);
}

async function loadStats(app) {
  app.adminStats = null;
  try {
    const [stats, { events }] = await Promise.all([app.api.stats(), app.api.logs(7)]);
    app.adminStats = { stats, events };
  } catch (e) { app.adminStats = { error: e.message }; }
  if (app.route.name === 'admin' && app.route.id === 'stats') app.render();
}

export function mount(app, root, tab) {
  app.on('log-filter', (el) => { app.logFilter = el.value; app.render(); });
  app.on('log-refresh', () => { loadStats(app); app.render(); });
  const estimate = () => {
    const set = (el, n, unit) => { if (el) { el.hidden = unit == null; el.textContent = t('estimate', usd(n * unit), n); } };
    set($('#enrich-est', root), enrichIds(app, root).length, textPrice(app.aiStatus?.[app.prefs.tier]?.model));
    set($('#bm-est', root), bulkIds(app, root).length, imagePrice($('#bm-source', root)?.value));
  };
  root.addEventListener('change', (e) => { if (/^(enrich|bm)-/.test(e.target.id)) estimate(); });
  if (tab === 'ai') estimate();
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tier]');
    if (!b) return;
    app.prefs.tier = b.dataset.tier; app.savePref('tier', app.prefs.tier);
    root.querySelectorAll('[data-tier]').forEach((x) => x.classList.toggle('on', x === b));
    estimate();
  });
  const saveCols = async (list) => {
    try { await app.api.saveCollections(list); app.collections = list; toast(t('saved')); app.render(); } catch (e) { toast(e.message, 'error'); }
  };
  app.on('rm-col', async (el) => {
    if (await confirmSheet(t('confirmDelCol'), t('del'), t('cancel'))) saveCols(app.collections.filter((c) => c.id !== el.dataset.id));
  });
  app.on('suggest-cols', async () => {
    const busy = app.busy(t('aiWorking'));
    try {
      const { collections } = await app.api.ai('collections', { tier: app.prefs.tier });
      busy();
      const lang = getLang();
      const box = $('#proposals', root);
      app.proposals = collections;
      box.innerHTML = html`${collections.map((c, i) => html`<div class="proposal">
        <strong>${pick(c.title, lang)}</strong><p class="muted">${pick(c.description, lang)}</p>
        <p class="small">${c.recipeIds.map((id) => pick(app.byId.get(id)?.t, lang)).join(' · ')}</p>
        <button class="btn small primary" data-act="add-col" data-i="${i}">${icon('plus', { size: 16 })} ${t('accept')}</button></div>`)}`.s;
    } catch (e) { busy(); toast(`${t('aiFailed')}: ${e.message}`, 'error'); }
  });
  app.on('add-col', (el) => {
    const c = app.proposals[Number(el.dataset.i)];
    const list = [...app.collections.filter((x) => x.id !== c.id), c];
    saveCols(list);
  });
  app.on('enrich', async () => {
    const ids = enrichIds(app, root);
    if (!ids.length) return toast(t('nothingToDo'));
    const busy = app.busy(t('progress', 0, ids.length));
    let ok = 0, fail = 0;
    for (const [i, id] of ids.entries()) {
      try {
        const { recipe } = await app.api.ai('enrich', { recipe: await app.api.getRecipe(id), tier: app.prefs.tier });
        app.upsertEntry((await app.api.saveRecipe(recipe)).recipe);
        ok++;
      } catch (e) { fail++; console.warn(`[enrich] ${id}: ${e.message}`); }
      $('.busy p').textContent = t('progress', i + 1, ids.length);
    }
    busy();
    if (app.recipe && ids.includes(app.recipe.id)) app.recipe = null;
    toast(t('doneCount', ok, fail), fail ? 'error' : 'info');
  });
  app.on('bm-run', () => bulkMedia(app, root));
  app.on('reindex', async () => {
    try { const res = await app.api.reindex(); if (res.index) app.setIndex(res.index.recipes); toast(t('reindexed')); } catch (e) { toast(e.message, 'error'); }
  });
  app.on('export', async () => {
    const data = JSON.stringify({ index: app.entries, collections: app.collections }, null, 2);
    toast((await copyText(data)) ? t('copiedData') : t('error'));
  });
  app.on('reset-demo', async () => {
    if (!(await confirmSheet(t('resetDemoConfirm'), t('resetDemo'), t('cancel')))) return;
    await app.api.reset(); location.hash = ''; location.reload();
  });
}

const scoped = (app, scope) => {
  const inScope = scope ? new Set(app.collections.find((c) => c.id === scope)?.recipeIds) : null;
  return app.entries.filter((e) => !inScope || inScope.has(e.id));
};
const enrichIds = (app, root) => scoped(app, $('#enrich-scope', root)?.value).filter((e) => !$('#enrich-missing', root)?.checked || !e.l?.includes('en')).map((e) => e.id);
const bulkIds = (app, root) => scoped(app, $('#bm-scope', root).value).filter((e) => !$('#bm-missing', root).checked || !e.img).map((e) => e.id);

/** Bulk "Get media": generate candidates for many recipes, then save only the ones left ticked. */
async function bulkMedia(app, root) {
  const source = $('#bm-source', root).value;
  if (!source) return toast(t('bmPickFirst'), 'error');
  const onlyMissing = $('#bm-missing', root).checked;
  const ids = scoped(app, $('#bm-scope', root).value).map((e) => e.id);
  const out = $('#bm-out', root);
  const lang = getLang();
  const recipes = new Map();
  const results = [];
  let stop = false;
  out.innerHTML = html`<p class="row between"><span data-prog></span><button class="btn small ghost" data-stop>${t('bmStop')}</button></p><div class="bm-grid"></div>`.s;
  out.querySelector('[data-stop]').addEventListener('click', () => { stop = true; });
  const grid = out.querySelector('.bm-grid');
  const prog = out.querySelector('[data-prog]');
  let done = 0;
  for (const id of ids) {
    if (stop) break;
    prog.textContent = t('progress', ++done, ids.length);
    const r = await app.api.getRecipe(id).catch(() => null);
    if (!r || (onlyMissing && r.image)) continue;
    recipes.set(id, r);
    const label = pick(r.title, lang);
    try {
      const res = await app.api.media(source === 'search' ? { recipe: r, slot: 'image', mode: 'search', n: 0 } : { recipe: r, slot: 'image', mode: 'ai', provider: source });
      if (res.done) throw new Error(t('mediaNone'));
      results.push({ id, ...res });
      grid.insertAdjacentHTML('beforeend', html`<label class="bm-item"><input type="checkbox" checked data-k="${results.length - 1}"><img src="${res.url}" alt="" loading="lazy"><span>${label}</span></label>`.s);
    } catch (e) {
      grid.insertAdjacentHTML('beforeend', html`<div class="bm-item failed"><span>${label}</span><small>${e.message}</small></div>`.s);
    }
  }
  prog.textContent = t('bmFound', results.length);
  out.querySelector('[data-stop]').remove();
  if (!results.length) return;
  const save = document.createElement('button');
  save.className = 'btn primary';
  save.textContent = t('bmSave');
  out.append(save);
  save.addEventListener('click', async () => {
    const picked = [...grid.querySelectorAll('[data-k]:checked')].map((x) => results[Number(x.dataset.k)]);
    let ok = 0, fail = 0;
    save.disabled = true;
    for (const { id, image, credit } of picked) {
      const r = recipes.get(id);
      const next = { ...r, image };
      if (credit && !(r.credits || []).some((c) => c.url === credit.url)) next.credits = [...(r.credits || []), credit];
      try { app.upsertEntry((await app.api.saveRecipe(next)).recipe); ok++; } catch (e) { fail++; console.warn(`[bulk media] ${id}: ${e.message}`); }
      save.textContent = t('progress', ok + fail, picked.length);
    }
    if (app.recipe && picked.some((x) => x.id === app.recipe.id)) app.recipe = null;
    toast(t('doneCount', ok, fail), fail ? 'error' : 'info');
    out.innerHTML = '';
  });
}
