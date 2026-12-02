// App shell: state, hash router, delegated actions, nav, timers bar, PWA + keep-awake wiring.
import { html, $, toast, haptic, sheet } from './ui.js';
import { icon } from './icons.js';
import { t, initLang, setLang, getLang, setTexts } from './i18n.js';
import { SearchIndex, EMPTY_FILTERS } from './shared/search.js';
import { toIndexEntry } from './shared/recipe.js';
import { pick } from './shared/units.js';
import { keepAwake, onWakeChange, state as wakeState } from './wakelock.js';
import { initPwa, onPwaChange, pwaState, promptInstall } from './pwa.js';
import { onTimers, listTimers, stopTimer, remaining, onTimerDone } from './timers.js';
import { fmtClock } from './i18n.js';
import * as Home from './views/home.js';
import * as Recipe from './views/recipe.js';
import * as Cook from './views/cook.js';
import * as Editor from './views/editor.js';
import * as Importer from './views/importer.js';
import * as Collections from './views/collections.js';
import * as Me from './views/me.js';
import * as Admin from './views/admin.js';
import * as Tags from './views/tags.js';
import * as Texts from './views/texts.js';
import * as ColEdit from './views/coledit.js';

const PREF_KEY = 'cb.prefs';
const INSTALL_SNOOZE = 30 * 86_400_000;
const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); } catch { return {}; } };

export async function start(cfg, api) {
  initLang();
  try { localStorage.setItem('cb.visits', String(Number(localStorage.getItem('cb.visits') || 0) + 1)); } catch { /* ignore */ }
  $('#toast').showPopover?.(); // keep the status region rendered so the first message is announced
  const prefs = { tier: 'free', keepAwake: false, smart: true, ...loadPrefs() };
  const app = {
    cfg, api, prefs,
    me: { role: 'guest' }, tax: null, entries: [], byId: new Map(), collections: [], search: null,
    q: '', filters: EMPTY_FILTERS(), sort: 'relevance', smartOn: prefs.smart, smart: null, collection: null,
    recipe: null, view: null, draft: null, draftErrors: [], aiStatus: null, proposals: [],
    actions: new Map(), cleanup: [], route: { name: 'home' },

    isAdmin() { return this.me.role === 'admin'; },
    canSmartAi() { return this.isAdmin(); }, // models are admin-only; viewers get the local rules engine
    on(act, fn) { this.actions.set(act, fn); },
    savePref(k, v) { this.prefs[k] = v; try { localStorage.setItem(PREF_KEY, JSON.stringify(this.prefs)); } catch { /* ignore */ } },

    setIndex(entries) {
      this.entries = entries;
      this.byId = new Map(entries.map((e) => [e.id, e]));
      this.search = new SearchIndex(entries, this.tax);
    },
    upsertEntry(recipe) {
      const e = toIndexEntry(recipe);
      this.setIndex([e, ...this.entries.filter((x) => x.id !== e.id)]);
    },
    removeEntry(id) { this.setIndex(this.entries.filter((x) => x.id !== id)); },

    effectiveQuery() { return this.smartOn && this.smart ? this.smart.keywords.join(' ') : this.q; },
    effectiveFilters() {
      if (!(this.smartOn && this.smart)) return this.filters;
      const a = this.filters, b = this.smart.filters, f = EMPTY_FILTERS();
      for (const k of ['cuisine', 'course', 'main', 'diet', 'exclude', 'excludeText']) f[k] = [...new Set([...a[k], ...b[k]])];
      f.maxTime = Math.min(a.maxTime || Infinity, b.maxTime || Infinity); if (f.maxTime === Infinity) f.maxTime = null;
      f.effortMax = Math.min(a.effortMax || 9, b.effortMax || 9); if (f.effortMax === 9) f.effortMax = null;
      return f;
    },
    currentResults() {
      let list = this.search.search(this.effectiveQuery(), this.effectiveFilters(), this.sort);
      if (this.collection) {
        const ids = this.collections.find((c) => c.id === this.collection)?.recipeIds || [];
        list = list.filter((d) => ids.includes(d.id));
      }
      return list;
    },
    async smartAi() {
      const q = this.q;
      const busy = this.busy(t('aiWorking'));
      try {
        const out = await this.api.ai('search', { q, lang: getLang(), tier: this.isAdmin() ? this.prefs.tier : 'free' });
        if (q === this.q) { this.smart = out; this.refreshHome?.(); }
      } catch (e) { toast(`${t('aiFailed')}: ${e.message}`, 'error'); }
      busy();
    },
    async toggleAwake(force) {
      const next = force ?? !wakeState().wanted;
      const st = await keepAwake(next);
      if (next) toast(st.mode === 'na' ? t('awakeNA') : t('awakeOn'), st.mode === 'na' ? 'error' : 'info');
      else toast(t('awakeOff'));
      haptic();
    },
    setLanguage(l) { setLang(l); this.render(); },
    /** Full-page sign-in (Cloudflare Access). Unsaved editor work survives the round trip. */
    signIn(next = location.hash || '#me') {
      if (this.draft) { try { sessionStorage.setItem('cb.draft', JSON.stringify({ draft: this.draft, hash: location.hash })); } catch { /* ignore */ } }
      try { sessionStorage.setItem('cb.signingIn', '1'); } catch { /* ignore */ }
      location.href = this.api.loginUrl(next);
    },
    signOut() {
      try { localStorage.removeItem('cb.signedIn'); } catch { /* ignore */ }
      const url = this.api.logoutUrl?.();
      if (url) { location.href = url; return; }
      this.api.signOut().catch(() => {}).then(() => { this.me = { role: 'guest' }; this.render(); });
    },
    busy(label) {
      const el = document.createElement('div');
      el.className = 'busy';
      el.innerHTML = html`<div class="busy-card"><div class="spinner"></div><p>${label}</p></div>`.s;
      document.body.append(el);
      return () => el.remove();
    },
    render: () => render(app),
  };

  // --- boot data
  $('#view').innerHTML = html`<div class="loading-page"><div class="spinner"></div>${t('loading')}</div>`.s;
  try {
    const { index, taxonomy, collections, texts, me } = await api.boot();
    app.texts = texts || {};
    setTexts(app.texts);
    app.tax = taxonomy;
    app.collections = collections || [];
    app.me = me || { role: 'guest' };
    try { if (app.me.user) localStorage.setItem('cb.signedIn', '1'); else localStorage.removeItem('cb.signedIn'); } catch { /* ignore */ }
    app.setIndex(index.recipes);
  } catch (e) {
    $('#view').innerHTML = html`<div class="empty">${icon('wifiOff')} ${t('error')}: ${e.message}</div>`.s;
    return;
  }
  if (app.smartOn) app.smart = null;
  // came back from a sign-in with an unsaved draft?
  try {
    const saved = JSON.parse(sessionStorage.getItem('cb.draft') || 'null');
    if (saved?.draft) { sessionStorage.removeItem('cb.draft'); app.draft = saved.draft; if (app.isAdmin() && saved.hash) { location.hash = saved.hash; toast(t('draftRestored')); } }
  } catch { /* ignore */ }
  // session ended mid-work (Access cookie expired): offer to sign in again without losing the draft
  api.onAuthLost = () => {
    if (app.me.role === 'guest' && !app.draft) return;
    app.me = { role: 'guest' };
    renderChrome(app);
    const s = sheet(html`<h2 class="sheet-title">${t('sessionExpired')}</h2>
      <div class="sheet-actions"><button class="btn ghost" data-close>${t('cancel')}</button><button class="btn primary" data-signin>${t('signInAgain')}</button></div>`);
    s.body.querySelector('[data-signin]').addEventListener('click', () => app.signIn());
  };

  // --- global delegated events
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
    const fn = app.actions.get(el.dataset.act);
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-act]');
    if (el && (el.tagName === 'SELECT' || el.type === 'checkbox')) app.actions.get(el.dataset.act)?.(el, e);
  });
  addEventListener('hashchange', () => route(app));

  // --- PWA, keep-awake, timers
  initPwa({ enableSw: cfg.mode !== 'demo', onUpdate: (apply) => updateBanner(apply) });
  onPwaChange(() => { renderChrome(app); if (app.route.name === 'me') app.render(); });
  onWakeChange(() => { for (const b of document.querySelectorAll('[data-act="awake"]')) { const s = wakeState(); b.classList.toggle('on', s.wanted); b.setAttribute('aria-pressed', s.wanted); } });
  if (prefs.keepAwake) {
    // browsers want a gesture first; arm on the first tap anywhere
    addEventListener('pointerdown', () => keepAwake(true), { once: true });
  }
  onTimers(() => renderTimers(app));
  onTimerDone((tm) => toast(`${t('timerDone')} ${tm.label}`));

  route(app);
  return app;
}

function updateBanner(apply) {
  const el = document.createElement('div');
  el.className = 'update-banner';
  el.innerHTML = html`<span>${t('updateReady')}</span><button class="btn small primary">${t('refresh')}</button>`.s;
  el.querySelector('button').onclick = () => apply();
  document.body.append(el);
}

async function route(app) {
  const h = decodeURIComponent(location.hash.slice(1));
  const prev = app.route;
  let next;
  if (!h) next = { name: 'home' };
  else if (h.startsWith('r-')) next = { name: 'recipe', id: h.slice(2) };
  else if (h.startsWith('cook-')) next = { name: 'cook', id: h.slice(5) };
  else if (h.startsWith('edit-')) next = { name: 'editor', id: h.slice(5) };
  else if (h === 'new') next = { name: 'editor', id: 'new' };
  else if (h.startsWith('col-')) next = { name: 'coledit', id: h.slice(4) };
  else if (h.startsWith('c-')) next = { name: 'home', collection: h.slice(2) };
  else if (h === 'admin' || h.startsWith('admin/')) next = { name: 'admin', id: Admin.TABS.includes(h.slice(6)) ? h.slice(6) : 'edit' };
  else if (['import', 'collections', 'me', 'tags', 'texts'].includes(h)) next = { name: h };
  else next = { name: 'home' };

  if (['editor', 'import', 'admin', 'tags', 'texts', 'coledit'].includes(next.name) && !app.isAdmin()) next = { name: 'me' };
  if (prev.name === 'cook' && next.name !== 'cook') Cook.leave(app);
  if (prev.name === 'editor' && next.name !== 'editor' && next.id !== 'new') app.draft = next.name === 'recipe' ? null : app.draft;
  app.route = next;
  if (next.name === 'recipe') app.sawRecipe = true;
  app.collection = next.name === 'home' ? next.collection || null : app.collection;

  if (next.name === 'recipe' || next.name === 'cook') {
    if (app.recipe?.id !== next.id) { render(app); await Recipe.load(app, next.id); }
    if (next.name === 'cook') await Cook.enter(app);
  }
  if (next.name === 'editor') { render(app); try { await Editor.load(app, next.id); } catch (e) { toast(e.message, 'error'); } }
  if (next.name === 'admin') Admin.load(app, next.id);
  if (next.name === 'tags') { app.tagList = null; render(app); await Tags.load(app); }
  if (next.name === 'coledit') ColEdit.load(app, next.id);
  if (app.route !== next) return; // navigated away while loading
  render(app);
  if (!(prev.name === next.name && prev.id === next.id)) window.scrollTo(0, 0);
}

const VIEWS = { home: Home, recipe: Recipe, cook: Cook, editor: Editor, import: Importer, collections: Collections, me: Me, admin: Admin, tags: Tags, texts: Texts, coledit: ColEdit };

function render(app) {
  app.cleanup.forEach((f) => f());
  app.cleanup = [];
  app.actions = new Map();
  app.refreshHome = null;
  try { if (app.me.user) localStorage.setItem('cb.signedIn', '1'); else localStorage.removeItem('cb.signedIn'); } catch { /* ignore */ }
  const V = VIEWS[app.route.name] || Home;
  const root = $('#view');
  root.innerHTML = V.render(app, app.route.id).s;
  root.dataset.view = app.route.name;
  V.mount?.(app, root, app.route.id);
  // global actions available on every view
  if (!app.actions.has('awake')) app.on('awake', () => app.toggleAwake());
  app.on('timer-stop', (el) => stopTimer(el.dataset.id));
  renderChrome(app);
  renderTimers(app);
  const title = app.route.name === 'recipe' && app.recipe ? `${pick(app.recipe.title, getLang())} · ${t('siteName')}` : t('siteName');
  document.title = title;
}

function renderChrome(app) {
  const r = app.route.name;
  const items = [
    { k: 'home', href: '#', ic: 'home', label: t('home'), on: r === 'home' || r === 'recipe' },
    { k: 'collections', href: '#collections', ic: 'book', label: t('collections'), on: r === 'collections' },
    ...(app.isAdmin() ? [{ k: 'import', href: '#import', ic: 'plus', label: t('import'), on: r === 'import' || r === 'editor' }] : []),
    { k: 'me', href: '#me', ic: 'user', label: t('account'), on: ['me', 'admin', 'tags', 'texts', 'coledit'].includes(r) },
  ];
  $('#nav').innerHTML = html`${items.map((i) => html`<a href="${i.href}" class="${i.on ? 'on' : ''}" ${i.on ? html`aria-current="page"` : ''}>${icon(i.ic)}<span>${i.label}</span></a>`)}`.s;
  $('#nav').setAttribute('aria-label', t('navPrimary'));
  $('#brand').textContent = t('siteName');
  const pwa = pwaState();
  const banner = $('#banner');
  const parts = [];
  if (app.cfg.mode === 'demo') parts.push(html`<span>${t('demoBanner')}</span> <a href="#me">${t('demoRole')}: <b>${t('role' + app.me.role[0].toUpperCase() + app.me.role.slice(1))}</b></a>`);
  if (!pwa.online) parts.push(html`<span>${icon('wifiOff', { size: 14 })} ${t('offline')}</span>`);
  banner.innerHTML = parts.map((p) => p.s).join(' · ');
  banner.hidden = !parts.length;
  document.body.classList.toggle('chrome-hidden', r === 'cook');
  installBanner(app);
}

/** Offer to install after a 2nd visit or a first recipe; "Not now" snoozes it for 30 days. */
function installBanner(app) {
  const pwa = pwaState();
  let ls = {};
  try { ls = { visits: Number(localStorage.getItem('cb.visits')), snoozed: Number(localStorage.getItem('cb.installSnoozed')) }; } catch { /* ignore */ }
  const want = !pwa.installed && (pwa.canPrompt || pwa.iosHint) && (ls.visits >= 2 || app.sawRecipe)
    && !(Date.now() - (ls.snoozed || 0) < INSTALL_SNOOZE) && app.route.name !== 'cook';
  let el = $('.install-banner');
  if (!want) { el?.remove(); return; }
  if (el) return;
  el = document.createElement('aside');
  el.className = 'install-banner';
  el.setAttribute('aria-label', t('installTitle'));
  el.innerHTML = html`<img src="icons/icon-192.png" alt="" width="44" height="44">
    <div><b>${t('installTitle')}</b><p>${pwa.canPrompt ? t('installPitch') : t('installIos')}</p></div>
    <div class="row gap">${pwa.canPrompt ? html`<button class="btn small primary" data-i="go">${t('installNow')}</button>` : ''}
    <button class="btn small ghost" data-i="later">${t('notNow')}</button></div>`.s;
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    if (b.dataset.i === 'later') { try { localStorage.setItem('cb.installSnoozed', String(Date.now())); } catch { /* ignore */ } el.remove(); return; }
    el.remove();
    if (await promptInstall()) toast(t('installed'));
  });
  document.body.append(el);
}

function renderTimers(app) {
  const bar = $('#timers');
  const ts = listTimers();
  bar.hidden = !ts.length;
  document.body.classList.toggle('has-timers', ts.length > 0);
  bar.innerHTML = html`${ts.map((tm) => html`<div class="timer-pill ${tm.done ? 'ringing' : ''}">${icon('timer', { size: 16 })}
    <span class="tl">${tm.label}</span><b>${tm.done ? t('timerDone') : fmtClock(remaining(tm))}</b>
    <button class="icon-btn small" data-act="timer-stop" data-id="${tm.id}" aria-label="${t('close')}">${icon('close', { size: 16 })}</button></div>`)}`.s;
}
