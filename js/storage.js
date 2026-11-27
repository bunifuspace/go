// All persistence lives here. Replace load/save with fetch() calls to move to a PHP/MySQL API.
import { normalizeWellness } from './wellness.js';
const KEY = 'ut:v1';
const blank = () => ({ profile: { name: '', university: '', course: '', onboarded: false }, courses: [], classes: [], clubs: [], wellness: normalizeWellness(), sprint: null,
  settings: { time24: true, weekStart: 1, theme: 'system', remind: 25, notify: false, semStart: '', semEnd: '', haptics: true } });
export function normalize(o = {}) {
  const b = blank();
  return { ...b, ...o, profile: { ...b.profile, ...o.profile }, settings: { ...b.settings, ...o.settings },
    courses: Array.isArray(o.courses) ? o.courses : [], classes: Array.isArray(o.classes) ? o.classes : [], clubs: Array.isArray(o.clubs) ? o.clubs : [], wellness: normalizeWellness(o.wellness), sprint: o.sprint && o.sprint.end ? o.sprint : null };
}
export function load() { try { return normalize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return normalize(); } }
export function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; } }
export function reset() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
export const uid = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
// First word only, capitalised when typed in lower case ("john smith" -> "John").
export function firstName(n) {
  const w = String(n ?? '').trim().split(/\s+/)[0];
  return w === w.toLowerCase() ? w.charAt(0).toLocaleUpperCase() + w.slice(1) : w;
}
