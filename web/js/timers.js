// Kitchen timers that survive navigation between steps and views.
let timers = []; // {id, label, end, total, done}
const subs = new Set();
let tick = null;
let audio = null;

const emit = () => subs.forEach((f) => f(timers));
export const onTimers = (f) => (subs.add(f), () => subs.delete(f));
export const listTimers = () => timers;

export function startTimer(label, seconds) {
  const id = Math.random().toString(36).slice(2);
  timers = [...timers, { id, label, total: seconds, end: Date.now() + seconds * 1000, done: false }];
  prime();
  ensureTick();
  emit();
  return id;
}
export function stopTimer(id) { timers = timers.filter((t) => t.id !== id); emit(); }
export const remaining = (t) => Math.max(0, Math.round((t.end - Date.now()) / 1000));

function ensureTick() {
  if (tick) return;
  tick = setInterval(() => {
    let changed = false;
    for (const t of timers) {
      if (!t.done && Date.now() >= t.end) { t.done = true; changed = true; ring(t); }
    }
    if (!timers.length) { clearInterval(tick); tick = null; }
    emit(changed);
  }, 1000);
}

// Audio must be unlocked by a user gesture (startTimer is called from a tap).
function prime() {
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { audio = null; }
}

let onRing = null;
export const onTimerDone = (f) => (onRing = f);

function ring(t) {
  try { navigator.vibrate?.([300, 120, 300, 120, 600]); } catch { /* no vibration */ }
  if (audio) {
    const now = audio.currentTime;
    [0, 0.35, 0.7, 1.4, 1.75, 2.1].forEach((dt) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, now + dt);
      g.gain.exponentialRampToValueAtTime(0.35, now + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.25);
      o.connect(g).connect(audio.destination);
      o.start(now + dt); o.stop(now + dt + 0.3);
    });
  }
  onRing?.(t);
}
