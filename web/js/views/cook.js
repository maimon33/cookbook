// Full-screen, thumb-first cook mode: one step at a time, swipe to move, timers, screen kept on.
import { html, $, haptic, toast } from '../ui.js';
import { icon } from '../icons.js';
import { t, getLang, fmtMinutes, fmtClock } from '../i18n.js';
import { pick } from '../shared/units.js';
import { ingredientList, mediaSrc } from './recipe.js';
import { startTimer, listTimers, remaining } from '../timers.js';
import { keepAwake, state as wakeState } from '../wakelock.js';

export function render(app) {
  const r = app.recipe;
  if (!r) return html`<div class="loading-page"><div class="spinner"></div></div>`;
  const lang = getLang();
  const v = app.view;
  const i = v.cookStep ?? 0;
  const n = r.steps.length;
  const finished = i >= n;
  const step = r.steps[Math.min(i, n - 1)];
  const factor = v.servings / (r.servings || 1);
  const awake = wakeState();
  const myTimer = listTimers().find((x) => x.label === `${pick(r.title, lang)} · ${i + 1}`);
  return html`<div class="cook ${r.bg ? 'has-bg' : ''}" role="dialog" aria-label="${t('cook')}" ${r.bg ? html`style="--cook-bg:url('${mediaSrc(app, r.bg)}')"` : ''}>
    <div class="cook-top">
      <button class="icon-btn" data-act="cook-close" aria-label="${t('backToRecipe')}">${icon('close')}</button>
      <div class="progress" aria-hidden="true"><span style="inline-size:${Math.round((Math.min(i + 1, n) / n) * 100)}%"></span></div>
      <button class="icon-btn awake-ind ${awake.on ? 'on' : awake.mode === 'na' ? 'na' : ''}" data-act="awake" aria-pressed="${String(awake.wanted)}" title="${awake.on ? t('awakeOn') : awake.mode === 'na' ? t('awakeNA') : t('awakeOff')}">${icon('sun')}</button>
    </div>
    ${finished ? html`<div class="cook-done">
        <p class="big">${t('bonAppetit')}</p>
        <button class="btn primary" data-act="cook-close">${t('backToRecipe')}</button>
      </div>` : html`
    <div class="cook-stage" id="stage">
      <p class="cook-count">${t('stepOf', i + 1, n)}</p>
      ${step.image ? html`<img class="cook-img" src="${mediaSrc(app, step.image)}" alt="">` : ''}
      <p class="cook-text">${pick(step.text, lang)}</p>
      ${step.uses?.length ? html`<div class="cook-needs"><h3>${t('youNeed')}</h3><ul class="ing-list compact">${ingredientList(r, lang, factor, new Set(), step.uses)}</ul></div>` : ''}
      ${step.timer ? (myTimer
        ? html`<div class="cook-timer running" data-timer="${myTimer.id}">${icon('timer', { size: 28 })}<span class="clock">${fmtClock(remaining(myTimer))}</span></div>`
        : html`<button class="cook-timer" data-act="cook-timer">${icon('timer', { size: 28 })}<span>${t('startTimer')} · ${fmtMinutes(Math.round(step.timer / 60) || 1)}</span></button>`) : ''}
    </div>`}
    <div class="cook-nav">
      <button class="btn ghost big" data-act="cook-prev" ${i === 0 ? 'disabled' : ''}>${icon('back')} ${t('prev')}</button>
      ${finished ? '' : html`<button class="btn primary big" data-act="cook-next">${i === n - 1 ? t('done') : t('next')} ${icon('fwd')}</button>`}
    </div>
  </div>`;
}

export async function enter(app) {
  app.view.cookStep = app.view.cookStep ?? 0;
  document.body.classList.add('cooking');
  // Cooking = screen stays on. The tap that opened cook mode counts as the user gesture.
  if (!wakeState().wanted) { app.view.cookOwnsWake = true; await keepAwake(true); }
}

export function leave(app) {
  document.body.classList.remove('cooking');
  if (app.view?.cookOwnsWake && !app.prefs.keepAwake) keepAwake(false);
  if (app.view) app.view.cookOwnsWake = false;
}

export function mount(app, root) {
  const r = app.recipe;
  if (!r) return;
  const v = app.view;
  const n = r.steps.length;
  const go = (d) => {
    const next = Math.max(0, Math.min(n, (v.cookStep ?? 0) + d));
    if (next === v.cookStep) return;
    v.cookStep = next;
    haptic(15);
    app.render();
  };
  app.on('cook-next', () => go(1));
  app.on('cook-prev', () => go(-1));
  app.on('cook-close', () => { location.hash = `r-${r.id}`; });
  app.on('awake', () => app.toggleAwake());
  app.on('cook-timer', () => {
    const st = r.steps[v.cookStep];
    startTimer(`${pick(r.title, getLang())} · ${v.cookStep + 1}`, st.timer);
    haptic(20);
    app.render();
  });

  // swipe: in RTL the next step comes from the left, so a rightward swipe advances
  const stage = $('.cook', root);
  let x0 = null, y0 = null;
  stage.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
    const rtl = document.documentElement.dir === 'rtl';
    go((dx > 0) === rtl ? 1 : -1);
  });
  $('#stage', root)?.addEventListener('click', (e) => {
    if (!e.target.closest('button, a') && !getSelection().toString()) go(1);
  });
  const onKey = (e) => {
    const rtl = document.documentElement.dir === 'rtl';
    if (e.key === 'ArrowLeft') go(rtl ? 1 : -1);
    else if (e.key === 'ArrowRight') go(rtl ? -1 : 1);
    else if (e.key === ' ' || e.key === 'Enter') { if (!e.target.closest('button')) { e.preventDefault(); go(1); } }
    else if (e.key === 'Escape') location.hash = `r-${r.id}`;
  };
  document.addEventListener('keydown', onKey);
  app.cleanup.push(() => document.removeEventListener('keydown', onKey));

  // live clock for a running timer on this step
  const clock = setInterval(() => {
    const el = $('[data-timer]', root);
    if (!el) return;
    const tm = listTimers().find((x) => x.id === el.dataset.timer);
    if (!tm) return;
    el.querySelector('.clock').textContent = tm.done ? t('timerDone') : fmtClock(remaining(tm));
    el.classList.toggle('ringing', tm.done);
  }, 500);
  app.cleanup.push(() => clearInterval(clock));
  if (wakeState().mode === 'na' && !v.naWarned) { v.naWarned = true; toast(t('awakeNA')); }
}
