// Account + device settings: sign-in, language, keep-screen-on, install app, demo role switcher.
import { html, $, toast } from '../ui.js';
import { icon } from '../icons.js';
import { t, getLang, LANG_LIST } from '../i18n.js';
import { pwaState, promptInstall } from '../pwa.js';

export function render(app) {
  const me = app.me;
  const pwa = pwaState();
  const roleLabel = { admin: t('roleAdmin'), viewer: t('roleViewer'), guest: t('roleGuest') }[me.role] || me.role;
  return html`<section class="page me">
    <h1>${t('account')}</h1>
    <div class="card-box">
      ${me.user ? html`<p>${t('signedInAs')} <strong dir="ltr">${me.user.email}</strong></p><p class="badge ${me.role}">${icon('shield', { size: 16 })} ${roleLabel}</p>`
        : html`<p class="muted">${t('guestNote')}</p>`}
      ${app.cfg.mode === 'demo' ? html`<div class="field"><span>${t('demoRole')}</span><div class="seg">
          ${['admin', 'viewer', 'guest'].map((r) => html`<button data-act="demo-role" data-role="${r}" class="${me.role === r ? 'on' : ''}">${t('role' + r[0].toUpperCase() + r.slice(1))}</button>`)}
        </div></div>`
        : me.user ? html`${me.role !== 'admin' ? html`<p class="notice error">${t('notAdmin')}</p>` : ''}<button class="btn ghost" data-act="sign-out">${t('signOut')}</button>`
        : app.cfg.authMode === 'google' ? html`<div id="gsi"></div>`
        : app.cfg.accessReady === false ? '' : html`<button class="btn primary" data-act="sign-in">${icon('shield', { size: 18 })} ${t('adminSignIn')}</button><p class="help">${t('adminSignInHelp')}</p>`}
      ${!me.user && app.cfg.devLogin ? html`<form id="dev-login" class="row gap"><input name="email" type="email" dir="ltr" placeholder="dev@local" required><button class="btn small">Dev login</button></form>` : ''}
      ${me.role !== 'admin' ? (me.user || app.cfg.mode === 'demo' ? html`<p class="help">${t('viewerNote')}</p>` : '') : html`<a class="btn ghost" href="#admin">${icon('shield', { size: 18 })} ${t('admin')}</a>`}
    </div>

    <h2 class="section-title">${t('settings')}</h2>
    <div class="card-box">
      <div class="field"><span>${icon('globe', { size: 18 })} ${t('language')}</span><div class="seg">
        ${LANG_LIST.map((l) => html`<button data-act="lang" data-l="${l}" class="${getLang() === l ? 'on' : ''}">${l === 'he' ? 'עברית' : 'English'}</button>`)}
      </div></div>
      <label class="switch"><span>${icon('sun', { size: 18 })} ${t('keepAwakeDefault')}</span>
        <input type="checkbox" data-act="awake-default" ${app.prefs.keepAwake ? 'checked' : ''}><i></i></label>
      <p class="help">${t('keepAwakeHelp')}</p>
    </div>

    <h2 class="section-title">${t('app')}</h2>
    <div class="card-box">
      ${pwa.installed ? html`<p>${icon('check', { size: 18 })} ${t('installed')}</p>`
        : pwa.canPrompt ? html`<button class="btn primary wide" data-act="install">${icon('download', { size: 18 })} ${t('installApp')}</button>`
        : pwa.iosHint ? html`<p>${icon('download', { size: 18 })} ${t('installIos')}</p>`
        : html`<p class="muted">${t('installHint')}</p>`}
      <p class="muted">${pwa.online ? (pwa.sw ? t('offlineReady') : '') : html`${icon('wifiOff', { size: 16 })} ${t('offline')}`}</p>
    </div>
    <p class="muted small">v${app.cfg.version || 'dev'} · ${app.cfg.mode}</p>
  </section>`;
}

export function mount(app, root) {
  app.on('lang', (el) => app.setLanguage(el.dataset.l));
  app.on('awake-default', (el) => { app.prefs.keepAwake = el.checked; app.savePref('keepAwake', el.checked); app.toggleAwake(el.checked); });
  app.on('install', async () => { if (await promptInstall()) toast(t('installed')); app.render(); });
  app.on('demo-role', async (el) => { app.me = await app.api.setRole(el.dataset.role); app.render(); });
  app.on('sign-out', () => app.signOut());
  app.on('sign-in', () => app.signIn('#me'));

  const dev = $('#dev-login', root);
  dev?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { app.me = await app.api.signInDev(dev.elements.email.value); app.render(); } catch (err) { toast(err.message, 'error'); }
  });

  const slot = $('#gsi', root);
  if (slot && app.cfg.authMode === 'google' && app.cfg.googleClientId) loadGoogle().then((google) => {
    google.accounts.id.initialize({
      client_id: app.cfg.googleClientId,
      callback: async ({ credential }) => {
        try { app.me = await app.api.signInGoogle(credential); toast(t('welcome')); app.render(); } catch (err) { toast(err.message, 'error'); }
      },
      ux_mode: 'popup',
    });
    google.accounts.id.renderButton(slot, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: getLang() });
  }).catch(() => { slot.textContent = t('googleBlocked'); });
}

let gsiPromise;
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  return (gsiPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve(window.google);
    s.onerror = reject;
    document.head.append(s);
  }));
}
