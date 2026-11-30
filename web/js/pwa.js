// PWA glue: service worker registration + updates, install prompt, online/offline state.
let deferredPrompt = null;
const subs = new Set();
const emit = () => subs.forEach((f) => f(pwaState()));

export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function pwaState() {
  return {
    installed: isStandalone(),
    canPrompt: !!deferredPrompt,
    iosHint: isIos() && !isStandalone(),
    online: navigator.onLine,
    sw: 'serviceWorker' in navigator && !!navigator.serviceWorker.controller,
  };
}
export const onPwaChange = (f) => (subs.add(f), () => subs.delete(f));

export async function promptInstall() {
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  emit();
  return outcome === 'accepted';
}

export function initPwa({ enableSw = true, onUpdate } = {}) {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; emit(); });
  addEventListener('appinstalled', () => { deferredPrompt = null; emit(); });
  addEventListener('online', emit);
  addEventListener('offline', emit);

  if (!enableSw || !('serviceWorker' in navigator)) return;
  if (!(location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) return;
  navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
    const watch = (w) => w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) onUpdate?.(() => w.postMessage('skipWaiting'));
    });
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => { /* sandboxed or blocked: app still works online */ });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}

/** Ask the SW to keep a recipe for offline use (it also caches every recipe you open). */
export function cacheForOffline(urls) {
  navigator.serviceWorker?.controller?.postMessage({ type: 'cache', urls });
}
