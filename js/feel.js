// Subtle feedback: short vibration ticks (Android browsers) and a gentle shake. iOS Safari ignores vibration.
let on = true;
export const setHaptics = v => { on = !!v; };
const buzz = p => { if (on) try { navigator.vibrate?.(p); } catch { /* unsupported */ } };
export const tap = () => buzz(6);
export const ok = () => buzz([8, 50, 8]);
export const bad = () => buzz([24, 40, 24]);
export function shake(el) { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); bad(); }
