// Tiny view helpers: auto-escaping html`` templates, toasts, bottom sheets.

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s ?? ''));

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmt(v) {
  if (v == null || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(fmt).join('');
  return esc(v);
}

/** html`<p>${userText}</p>` escapes every interpolation unless wrapped in raw(). */
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += fmt(vals[i]); });
  return new Raw(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let toastTimer;
export function toast(msg, kind = 'info') {
  const el = $('#toast');
  el.hidePopover?.();
  el.showPopover?.(); // re-show so it stacks above an open sheet
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = 'toast'), kind === 'error' ? 6000 : 3000);
}

/** Bottom sheet on mobile, centered dialog on desktop. Returns close(). */
let sheetIds = 0;
export function sheet(content, { onClose, label = '' } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  dlg.setAttribute('closedby', 'any');
  dlg.innerHTML = '<div class="sheet-grip" aria-hidden="true"></div><div class="sheet-body"></div>';
  const body = $('.sheet-body', dlg);
  if (typeof content === 'string' || content instanceof Raw) body.innerHTML = String(content);
  else body.append(content);
  const heading = $('h1, h2, h3', body);
  if (heading) { heading.id ||= `sheet-title-${++sheetIds}`; dlg.setAttribute('aria-labelledby', heading.id); } else if (label) dlg.setAttribute('aria-label', label);
  document.body.append(dlg);
  dlg.showModal();
  const close = () => dlg.close();
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  if (!('closedBy' in HTMLDialogElement.prototype)) { // Safari: no closedby, so close on a press and release outside the sheet
    const outside = (e) => { const r = dlg.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
    let pressedOutside = false;
    dlg.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
    dlg.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) close(); });
  }
  // swipe the grip down to dismiss
  let y0 = null;
  dlg.addEventListener('touchstart', (e) => { if (body.scrollTop <= 0) y0 = e.touches[0].clientY; }, { passive: true });
  dlg.addEventListener('touchmove', (e) => { if (y0 != null) { const dy = Math.max(0, e.touches[0].clientY - y0); dlg.style.transform = `translateY(${dy}px)`; } }, { passive: true });
  dlg.addEventListener('touchend', (e) => { if (y0 != null) { const dy = e.changedTouches[0].clientY - y0; dlg.style.transform = ''; y0 = null; if (dy > 90) close(); } });
  return { close, body };
}

/** In-page confirm (alert/confirm are blocked in sandboxes and ugly on mobile). */
export function confirmSheet(text, okLabel, cancelLabel) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet(html`<p class="confirm-text">${text}</p>
      <div class="row gap end"><button class="btn ghost" data-no>${cancelLabel}</button><button class="btn danger" data-yes>${okLabel}</button></div>`,
      { onClose: () => { if (!done) resolve(false); } });
    s.body.addEventListener('click', (e) => {
      if (e.target.closest('[data-yes]')) { done = true; resolve(true); s.close(); }
      if (e.target.closest('[data-no]')) { done = true; resolve(false); s.close(); }
    });
  });
}

export function haptic(ms = 10) { try { navigator.vibrate?.(ms); } catch { /* not supported */ } }

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
