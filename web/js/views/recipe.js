import { html, raw, $, $$, sheet, toast, haptic, copyText, confirmSheet } from '../ui.js';
import { icon } from '../icons.js';
import { t, getLang, fmtMinutes, otherLang } from '../i18n.js';
import { coverFor } from '../cover.js';
import { formatItem, pick } from '../shared/units.js';
import { languagesOf, toIndexEntry } from '../shared/recipe.js';
import { recipeDiff } from '../shared/diff.js';
import { textPrice, imagePrice, usd } from '../shared/prices.js';
import { startTimer } from '../timers.js';
import { state as wakeState } from '../wakelock.js';

export function ingredientList(r, lang, factor, checked = new Set(), only = null) {
  let flat = -1;
  return html`${r.ingredients.map((sec) => {
    const rows = sec.items.map((it) => {
      flat++;
      if (only && !only.includes(flat)) return '';
      const f = formatItem(it, lang, factor);
      const id = flat;
      const cells = html`<span class="tick">${icon('check', { size: 16 })}</span>
        <span class="qty">${f.qty}${f.unit ? ' ' + f.unit : ''}</span>
        <span class="name">${f.name}</span>`;
      if (only) return html`<li class="ing">${cells}</li>`;
      return html`<li class="ing ${checked.has(id) ? 'done' : ''}"><button type="button" class="ing-row" data-act="ing" data-i="${id}" aria-pressed="${String(checked.has(id))}">${cells}</button></li>`;
    });
    return html`${sec.title && !only ? html`<li class="ing-section">${pick(sec.title, lang)}</li>` : ''}${rows}`;
  })}`;
}

function stars(app, r) {
  const can = app.isAdmin();
  return html`<div class="stars ${can ? 'editable' : ''}" aria-label="${t('score')}: ${r.score || 0}/5">
    ${[1, 2, 3, 4, 5].map((n) => {
      const cls = r.score >= n ? 'on' : r.score >= n - 0.5 ? 'half' : '';
      return can ? html`<button class="star ${cls}" data-act="score" data-n="${n}" aria-label="${n}">${icon('star', { size: 20 })}</button>`
        : html`<span class="star ${cls}">${icon('star', { size: 18 })}</span>`;
    })}</div>`;
}

export function render(app, id) {
  const r = app.recipe;
  if (!r || r.id !== id) return html`<div class="loading-page"><div class="spinner"></div>${t('loading')}</div>`;
  const lang = getLang();
  const entry = toIndexEntry(r);
  const title = pick(r.title, lang);
  const langs = languagesOf(r);
  const v = app.view;
  const factor = v.servings / (r.servings || 1);
  const awake = wakeState();
  return html`<article class="recipe">
    <div class="appbar">
      <button class="icon-btn" data-act="back" aria-label="${t('back')}">${icon('back')}</button>
      <span class="appbar-title">${title}</span>
      <button class="icon-btn ${awake.wanted ? 'on' : ''}" data-act="awake" aria-pressed="${String(awake.wanted)}" aria-label="${t('keepAwake')}">${icon('sun')}</button>
      <button class="icon-btn" data-act="share" aria-label="${t('share')}">${icon('share')}</button>
      ${app.isAdmin() ? html`<button class="icon-btn" data-act="admin-menu" aria-label="${t('more')}">${icon('more')}</button>` : ''}
    </div>
    <div class="recipe-cover">${raw(coverFor(entry, title, r.image, app.cfg.dataBase))}</div>
    <header class="recipe-head">
      <p class="eyebrow">${[app.tax.cuisine.items[r.cuisine]?.[lang], app.tax.course.items[r.course]?.[lang]].filter(Boolean).join(' · ')}</p>
      <h1>${title}</h1>
      ${pick(r.summary, lang) ? html`<p class="summary">${pick(r.summary, lang)}</p>` : ''}
      <div class="meta">
        ${r.time?.total ? html`<span>${icon('timer', { size: 16 })} ${fmtMinutes(r.time.total)}</span>` : ''}
        <span class="effort e${r.effort}">${app.tax.effort.items[r.effort]?.[lang]}</span>
        ${(r.diet || []).map((d) => html`<span class="tag">${app.tax.diet.items[d]?.[lang] || d}</span>`)}
      </div>
      ${stars(app, r)}
      ${!langs.includes(lang) ? html`<div class="notice">${t('onlyIn', t('langName')[langs[0] || r.lang])}
        ${app.isAdmin() ? html`<button class="btn small" data-act="ai-translate" data-to="${lang}">${icon('wand', { size: 16 })} ${t('aiTranslate', t('langName')[lang])}</button>` : ''}</div>` : ''}
    </header>

    <div class="tabs" role="tablist" aria-label="${title}">
      <button type="button" role="tab" id="tab-ing" aria-selected="${String(v.tab === 'ing')}" tabindex="${v.tab === 'ing' ? 0 : -1}" data-act="tab" data-tab="ing">${t('ingredients')}</button>
      <button type="button" role="tab" id="tab-steps" aria-selected="${String(v.tab === 'steps')}" tabindex="${v.tab === 'steps' ? 0 : -1}" data-act="tab" data-tab="steps">${t('steps')}</button>
    </div>

    <div class="recipe-body tab-${v.tab}">
      <section class="ingredients" role="tabpanel" aria-labelledby="tab-ing">
        <div class="servings">
          <span>${t('servings')}</span>
          <button class="icon-btn small" data-act="serv" data-d="-1" aria-label="${t('fewerServings')}">${icon('minus', { size: 18 })}</button>
          <output>${v.servings}</output>
          <button class="icon-btn small" data-act="serv" data-d="1" aria-label="${t('moreServings')}">${icon('plus', { size: 18 })}</button>
        </div>
        <ul class="ing-list">${ingredientList(r, lang, factor, v.checked)}</ul>
      </section>
      <section class="method" role="tabpanel" aria-labelledby="tab-steps">
        <ol class="steps">${r.steps.map((s, i) => html`<li class="step ${v.doneSteps.has(i) ? 'done' : ''}" data-act="step" data-i="${i}">
          <button type="button" class="num" data-act="step" data-i="${i}" aria-pressed="${String(v.doneSteps.has(i))}" aria-label="${t('stepN', i + 1)}">${i + 1}</button>
          <p>${pick(s.text, lang)}</p>
          ${s.timer ? html`<button class="timer-chip" data-act="timer" data-i="${i}">${icon('timer', { size: 16 })} ${fmtMinutes(Math.round(s.timer / 60) || 1)}</button>` : ''}
        </li>`)}</ol>
        ${r.credits?.length ? html`<p class="source">${t('photosBy')}: ${r.credits.map((c, i) => html`${i ? ', ' : ''}<a href="${c.url}" target="_blank" rel="noopener noreferrer">${c.name}</a>`)} ${t('onUnsplash')}</p>` : ''}
        ${r.source?.url ? html`<p class="source">${t('source')}: <a href="${r.source.url}" target="_blank" rel="noopener noreferrer">${r.source.name || r.source.url}</a></p>` : ''}
      </section>
    </div>
    <button class="fab" data-act="cook">${icon('play', { size: 20 })}<span>${t('cook')}</span></button>
  </article>`;
}

export async function load(app, id) {
  if (app.recipe?.id === id) return;
  app.recipe = null;
  try {
    const r = await app.api.getRecipe(id);
    if (app.route.id !== id) return; // user moved on while this was loading; a late answer must not replace the newer recipe
    app.recipe = r;
    app.view = { tab: 'ing', servings: r.servings || 4, checked: new Set(), doneSteps: new Set() };
  } catch (e) {
    if (app.route.id !== id) return;
    toast(e.status === 404 ? t('notFound') : t('offline'), 'error');
    location.hash = '';
  }
}

export function mount(app, root, id) {
  const r = app.recipe;
  if (!r || r.id !== id) return;
  const lang = getLang();
  const v = app.view;
  // show the title in the app bar once the big title scrolls away
  const head = $('h1', root);
  if (head && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(([e]) => root.querySelector('.appbar').classList.toggle('scrolled', !e.isIntersecting), { rootMargin: '-56px 0px 0px 0px' });
    io.observe(head);
    app.cleanup.push(() => io.disconnect());
  }
  app.on('back', () => (history.length > 1 ? history.back() : (location.hash = '')));
  const selectTab = (tab) => { v.tab = tab; app.render(); $(`#tab-${tab}`)?.focus(); };
  app.on('tab', (el) => selectTab(el.dataset.tab));
  $('.tabs', root).addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    selectTab(e.key === 'Home' ? 'ing' : e.key === 'End' ? 'steps' : v.tab === 'ing' ? 'steps' : 'ing');
  });
  app.on('serv', (el) => { v.servings = Math.max(1, v.servings + Number(el.dataset.d)); haptic(); app.render(); });
  app.on('ing', (el) => { const i = Number(el.dataset.i); v.checked.has(i) ? v.checked.delete(i) : v.checked.add(i); el.setAttribute('aria-pressed', v.checked.has(i)); el.closest('.ing').classList.toggle('done'); haptic(); });
  app.on('step', (el, e) => {
    if (e.target.closest('[data-act="timer"]')) return;
    const i = Number(el.dataset.i);
    const li = el.closest('.step');
    v.doneSteps.has(i) ? v.doneSteps.delete(i) : v.doneSteps.add(i);
    li.classList.toggle('done');
    $('.num', li).setAttribute('aria-pressed', v.doneSteps.has(i));
  });
  app.on('timer', (el) => { const s = r.steps[Number(el.dataset.i)]; startTimer(`${pick(r.title, lang)} · ${Number(el.dataset.i) + 1}`, s.timer); haptic(20); toast(`${t('startTimer')} ${fmtMinutes(Math.round(s.timer / 60) || 1)}`); });
  app.on('cook', () => { location.hash = `cook-${r.id}`; });
  app.on('awake', () => app.toggleAwake());
  app.on('share', async () => {
    const url = location.href;
    if (navigator.share && app.cfg.mode !== 'demo') { try { await navigator.share({ title: pick(r.title, lang), url }); return; } catch { /* cancelled */ } }
    toast((await copyText(url)) ? t('copied') : url);
  });
  app.on('score', async (el) => {
    const n = Number(el.dataset.n);
    const score = r.score === n ? n - 0.5 : n; // tap the same star again for a half star
    try { const res = await app.api.setScore(r.id, score); r.score = res.recipe.score; app.upsertEntry(res.recipe); haptic(); toast(t('scoreSet')); app.render(); }
    catch (e) { toast(e.message, 'error'); }
  });
  app.on('ai-translate', (el) => aiTranslate(app, el.dataset.to));
  app.on('admin-menu', () => adminMenu(app));
}

function collectionsSheet(app, r) {
  const lang = getLang();
  const s = sheet(html`<h2 class="sheet-title">${t('addToCollection')}</h2>
    <form class="col-pick">
      ${app.collections.map((c) => html`<label class="check"><input type="checkbox" name="col" value="${c.id}" ${c.recipeIds.includes(r.id) ? 'checked' : ''}> ${pick(c.title, lang)}</label>`)}
      <a class="btn ghost small" href="#col-new" data-close>${icon('plus', { size: 16 })} ${t('newCollection')}</a>
      <div class="row gap end"><button type="button" class="btn ghost" data-close>${t('cancel')}</button><button class="btn primary">${t('save')}</button></div>
    </form>`);
  $('form', s.body).addEventListener('submit', async (e) => {
    e.preventDefault();
    const on = new Set(new FormData(e.target).getAll('col'));
    const list = app.collections.map((c) => ({ ...c, recipeIds: on.has(c.id) ? [...new Set([...c.recipeIds, r.id])] : c.recipeIds.filter((x) => x !== r.id) }));
    try { app.collections = (await app.api.saveCollections(list)).collections; toast(t('saved')); s.close(); } catch (err) { toast(err.message, 'error'); }
  });
}

function adminMenu(app) {
  const r = app.recipe;
  const lang = getLang();
  const s = sheet(html`<h2 class="sheet-title">${pick(r.title, lang)}</h2>
    <div class="menu">
      <button data-m="edit">${icon('edit')} ${t('edit')}</button>
      <button data-m="cols">${icon('book')} ${t('addToCollection')}</button>
      <p class="menu-label">${t('aiTools')} · ${tierToggle(app)}</p>
      <button data-m="tr-${otherLang()}">${icon('globe')} ${t('aiTranslate', t('langName')[otherLang()])}</button>
      <button data-m="tr-${lang}">${icon('globe')} ${t('aiPolish', t('langName')[lang])}</button>
      <button data-m="steps">${icon('wand')} ${t('aiSteps')}</button>
      <button data-m="media">${icon('sparkle')} ${t('getMedia')}</button>
      <button data-m="cover">${icon('sparkle')} ${t('aiCover')}</button>
      ${r.image ? html`<button data-m="rm-image">${icon('close')} ${t('removeImage')}</button>` : ''}
      <button data-m="delete" class="danger">${icon('trash')} ${t('del')}</button>
    </div>`, { label: t('aiTools') });
  s.body.addEventListener('click', async (e) => {
    const tier = e.target.closest('[data-tier]');
    if (tier) { app.prefs.tier = tier.dataset.tier; app.savePref('tier', app.prefs.tier); $$('[data-tier]', s.body).forEach((b) => b.classList.toggle('on', b === tier)); return; }
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (!m) return;
    s.close();
    if (m === 'edit') location.hash = `edit-${r.id}`;
    else if (m === 'cols') collectionsSheet(app, r);
    else if (m.startsWith('tr-')) aiTranslate(app, m.slice(3));
    else if (m === 'steps') aiRun(app, 'steps', { recipe: r });
    else if (m === 'media') mediaSheet(app);
    else if (m === 'cover') aiCover(app);
    else if (m === 'rm-image') saveAndShow(app, { ...r, image: null });
    else if (m === 'delete') {
      if (!(await confirmSheet(t('confirmDel'), t('del'), t('cancel')))) return;
      try { await app.api.deleteRecipe(r.id); app.removeEntry(r.id); toast(t('deleted')); location.hash = ''; } catch (err) { toast(err.message, 'error'); }
    }
  });
}

export function tierToggle(app) {
  const price = (k) => usd(textPrice(app.aiStatus?.[k]?.model));
  return html`<span class="seg tiny">${['free', 'premium'].map((k) => html`<button data-tier="${k}" class="${app.prefs.tier === k ? 'on' : ''}" title="${price(k) && t('perRecipe')}">${t(k === 'free' ? 'tierFree' : 'tierPremium')}${price(k) ? html` <small>${price(k)}</small>` : ''}</button>`)}</span>`;
}

export const mediaOptions = (st, withSearch) => html`${(st?.media?.gemini || []).map((m) => html`<option value="gemini:${m}">Gemini · ${m} · ${usd(imagePrice(`gemini:${m}`))} ${t('perImage')}</option>`)}${st?.media?.cloudflare ? html`<option value="cloudflare">Cloudflare · Workers AI · ${usd(imagePrice('cloudflare'))} ${t('perImage')}</option>` : ''}${withSearch && st?.media?.search ? html`<option value="search">Unsplash · ${t('mediaSearch')} · $0</option>` : ''}`;

async function aiTranslate(app, to) { await aiRun(app, 'translate', { recipe: app.recipe, to }); }

/** Run an AI task on the current recipe, preview the result in the editor-less review sheet, save on confirm. */
async function aiRun(app, task, payload) {
  const busy = app.busy(t('aiWorking'));
  try {
    const out = await app.api.ai(task, { ...payload, tier: app.prefs.tier });
    busy();
    reviewSheet(app, out.recipe);
  } catch (e) { busy(); toast(`${t('aiFailed')}: ${e.message}`, 'error'); }
}

const sectionLabel = (key, lang) => (key === 'title' || key === 'summary' ? t(`${key}${lang === 'he' ? 'He' : 'En'}`) : key === 'details' ? t('details') : `${t(key)} · ${t('langName')[lang]}`);

function diffLines(ops) {
  const rows = [];
  for (let i = 0; i < ops.length;) {
    let j = i;
    while (j < ops.length && ops[j].t === '=') j++;
    const same = j - i;
    if (same > 2) {
      if (i > 0) rows.push(html`<li class="d-same">${ops[i].v}</li>`);
      rows.push(html`<li class="d-gap">${t('unchangedN', same - (i > 0) - (j < ops.length))}</li>`);
      if (j < ops.length) rows.push(html`<li class="d-same">${ops[j - 1].v}</li>`);
    } else for (let k = i; k < j; k++) rows.push(html`<li class="d-same">${ops[k].v}</li>`);
    for (i = j; i < ops.length && ops[i].t !== '='; i++) rows.push(html`<li class="${ops[i].t === '-' ? 'd-del' : 'd-add'}">${ops[i].v}</li>`);
  }
  return html`<ul class="diff-lines">${rows}</ul>`;
}

function reviewSheet(app, proposed) {
  const parts = recipeDiff(app.recipe, proposed);
  const s = sheet(html`<h2 class="sheet-title">${t('aiReview')}</h2>
    <div class="review">
      ${parts.length ? parts.map((p) => html`<section class="diff-part"><h3>${sectionLabel(p.key, p.lang)}</h3>
        ${p.kind === 'words' ? html`<p class="diff-words" dir="${p.lang === 'en' ? 'ltr' : 'rtl'}">${p.ops.map((o) => (o.t === '=' ? o.v : o.t === '-' ? html`<del>${o.v}</del>` : html`<ins>${o.v}</ins>`))}</p>`
          : html`<div dir="${p.lang === 'en' ? 'ltr' : p.lang === 'he' ? 'rtl' : 'auto'}">${diffLines(p.ops)}</div>`}</section>`) : html`<p class="muted">${t('noChanges')}</p>`}
    </div>
    <div class="sheet-actions"><button class="btn ghost" data-close>${t('discard')}</button><button class="btn primary" data-save>${t('save')}</button></div>`, { label: t('aiReview') });
  s.body.querySelector('[data-save]').addEventListener('click', () => { s.close(); saveAndShow(app, proposed); });
}

async function saveAndShow(app, recipe) {
  try {
    const res = await app.api.saveRecipe(recipe);
    app.recipe = res.recipe;
    app.upsertEntry(res.recipe);
    toast(t('saved'));
    app.render();
  } catch (e) { toast(`${t('invalid')} ${e.message}`, 'error'); }
}

async function aiCover(app) {
  const r = app.recipe;
  const busy = app.busy(t('aiWorking'));
  try {
    const out = await app.api.ai('cover', { recipe: r, tier: app.prefs.tier });
    busy();
    const s = sheet(html`<h2 class="sheet-title">${t('aiCover')}</h2>
      <img class="cover-preview" src="${out.url || out.image}" alt="">
      <div class="sheet-actions"><button class="btn ghost" data-close>${t('discard')}</button><button class="btn primary" data-save>${t('saveCover')}</button></div>`);
    s.body.querySelector('[data-save]').addEventListener('click', () => { s.close(); saveAndShow(app, { ...r, image: out.image }); });
  } catch (e) { busy(); toast(`${t('aiFailed')}: ${e.message}`, 'error'); }
}

export const mediaSrc = (app, img) => (/^(https:|data:)/.test(img) ? img : `${app.cfg.dataBase}/${img}`);

/** "Get media": pick a slot and a source, step through candidates with "Next", save the one you like. */
function mediaSheet(app) {
  const r = app.recipe;
  const st = { slot: 'image', mode: 'ai', n: 0, out: null, provider: '' };
  const slots = [['image', t('slotImage')], ['bg', t('slotBg')]];
  const s = sheet(html`<h2 class="sheet-title">${t('getMedia')}</h2>
    <div class="media-pick">
      <select data-slot aria-label="${t('bmSlots')}">${slots.map(([k, label]) => html`<option value="${k}">${label}</option>`)}</select>
      <span class="seg">${[['ai', t('mediaAuto')], ['search', t('mediaSearch')], ['file', t('mediaFile')], ['url', t('mediaUrl')]].map(([k, label]) => html`<button data-mode="${k}" class="${k === 'ai' ? 'on' : ''}" aria-pressed="${String(k === 'ai')}">${label}</button>`)}</span>
    </div>
    <div class="media-src" data-src="ai"><select data-provider aria-label="${t('bmSource')}"><option value="">${t('bmPick')}</option></select></div>
    <label class="media-src" data-src="file" hidden>${t('mediaFile')}<input type="file" accept="image/png,image/jpeg,image/webp" data-file></label>
    <form class="media-src row" data-src="url" hidden><input type="url" dir="ltr" placeholder="https://…/photo.jpg" aria-label="${t('mediaUrl')}" data-url required><button class="btn">${t('mediaLoad')}</button></form>
    <div class="media-preview" aria-live="polite"></div>
    <div class="sheet-actions"><button class="btn ghost" data-close>${t('discard')}</button><button class="btn" data-go>${t('mediaGo')}</button><button class="btn" data-next hidden>${t('mediaNext')}</button><button class="btn primary" data-save disabled>${t('save')}</button></div>`);
  const $b = (q) => s.body.querySelector(q);
  const status = app.aiStatus ? Promise.resolve(app.aiStatus) : app.api.aiStatus().then((x) => (app.aiStatus = x));
  status.then((x) => {
    $b('[data-provider]').insertAdjacentHTML('beforeend', mediaOptions(x, false).s);
  }).catch(() => {});
  const reset = () => {
    st.out = null; st.n = 0;
    $b('[data-save]').disabled = true;
    $b('[data-next]').hidden = true;
    $b('[data-go]').hidden = !(st.mode === 'ai' || st.mode === 'search');
    $b('[data-go]').textContent = st.mode === 'search' ? t('mediaSearchGo') : t('mediaGo');
    s.body.querySelectorAll('[data-src]').forEach((el) => { el.hidden = el.dataset.src !== st.mode; });
    $b('.media-preview').innerHTML = '';
  };
  // Nothing is generated until the admin presses a button: AI calls cost money.
  const fetchOne = async (source) => {
    if (st.mode === 'ai' && !st.provider) return toast(t('mediaPickModel'), 'error');
    st.out = null;
    $b('[data-save]').disabled = true;
    $b('.media-preview').innerHTML = '<div class="spinner"></div>';
    try {
      const out = await app.api.media({ recipe: r, slot: st.slot, mode: st.mode, n: st.n, source, provider: st.mode === 'ai' ? st.provider : undefined });
      if (out.done) { $b('.media-preview').innerHTML = html`<p class="muted">${t('mediaNone')}</p>`.s; return; }
      st.out = out;
      $b('.media-preview').innerHTML = html`<img src="${out.url}" alt="">${out.credit ? html`<p class="muted small">${t('photosBy')}: ${out.credit.name} ${t('onUnsplash')}</p>` : ''}`.s;
      $b('[data-save]').disabled = false;
    } catch (e) { $b('.media-preview').innerHTML = html`<p class="muted">${t('aiFailed')}: ${e.message}</p>`.s; }
    $b('[data-next]').hidden = !(st.mode === 'ai' || st.mode === 'search');
  };
  $b('[data-slot]').addEventListener('change', (e) => { st.slot = e.target.value; reset(); });
  s.body.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    st.mode = b.dataset.mode;
    s.body.querySelectorAll('[data-mode]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    reset();
  }));
  $b('[data-provider]').addEventListener('change', (e) => { st.provider = e.target.value; reset(); });
  $b('[data-go]').addEventListener('click', () => { st.n = 0; fetchOne(); });
  $b('[data-next]').addEventListener('click', () => { st.n++; fetchOne(); });
  $b('[data-file]').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) fetchOne(await shrinkImage(f)); });
  $b('form[data-src="url"]').addEventListener('submit', (e) => { e.preventDefault(); fetchOne($b('[data-url]').value.trim()); });
  $b('[data-save]').addEventListener('click', () => {
    const { image, credit } = st.out;
    const next = { ...r, [st.slot]: image };
    if (credit && !(r.credits || []).some((c) => c.url === credit.url)) next.credits = [...(r.credits || []), credit];
    s.close();
    saveAndShow(app, next);
  });
  reset();
}

/** Phone photos are big: scale to ≤1600px JPEG so the upload fits the API body limit. */
async function shrinkImage(file, max = 1600) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
