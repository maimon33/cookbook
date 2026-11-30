// Keep the screen on while cooking.
// 1) Screen Wake Lock API (Chrome/Android, Safari 16.4+, iOS home-screen apps 18.4+)
// 2) fallback: a tiny muted looping inline video, which keeps older iOS/Android awake
// The lock is dropped by the browser whenever the tab is hidden; we re-acquire on return.
import VIDEO from './awake-video.js';

let wanted = false;
let sentinel = null;
let video = null;
let mode = 'off'; // 'off' | 'lock' | 'video' | 'na'
const subs = new Set();
const emit = () => subs.forEach((f) => f(state()));

export const state = () => ({ wanted, mode, on: mode === 'lock' || mode === 'video' });
export const onWakeChange = (f) => (subs.add(f), () => subs.delete(f));

async function viaLock() {
  if (!('wakeLock' in navigator)) return false;
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => {
      sentinel = null;
      if (mode === 'lock') { mode = 'off'; emit(); } // re-acquired on visibilitychange while wanted
    });
    mode = 'lock';
    return true;
  } catch {
    return false; // NotAllowedError: hidden tab, low battery, or blocked by permissions policy (sandboxed frames)
  }
}

async function viaVideo() {
  try {
    if (!video) {
      video = document.createElement('video');
      Object.assign(video, { muted: true, loop: true, playsInline: true, src: VIDEO });
      video.setAttribute('playsinline', '');
      video.setAttribute('muted', '');
      video.setAttribute('aria-hidden', 'true');
      video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0.01;pointer-events:none;bottom:0;left:0';
      document.body.append(video);
    }
    await video.play();
    mode = 'video';
    return true;
  } catch {
    return false;
  }
}

/** Call from a user gesture (tap) the first time, so the video fallback may start. */
export async function keepAwake(on) {
  wanted = on;
  if (!on) {
    try { await sentinel?.release(); } catch { /* already released */ }
    sentinel = null;
    video?.pause();
    mode = 'off';
    emit();
    return state();
  }
  if (!(await viaLock()) && !(await viaVideo())) mode = 'na';
  emit();
  return state();
}

document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !wanted) return;
  if (mode === 'video') { video?.play().catch(() => {}); return; }
  if (!sentinel) { if (!(await viaLock())) await viaVideo(); emit(); }
});
