// Wellness engine: today's reminders (hydration, meals, movement, wind-down, custom). Any reminder that lands inside a class is held until it ends.
import { occurrencesOn, ymd, toMin, addDays } from './timetable.js';

export const DEFAULTS = () => ({
  water: { on: true, every: 120, from: '08:00', until: '20:00', goal: 8, log: {} },
  meals: { breakfast: { on: true, time: '07:30' }, lunch: { on: true, time: '12:30' }, dinner: { on: true, time: '18:30' } },
  move: { on: true }, sleep: { on: false, time: '22:30' }, custom: [], alert: true, sent: { date: '', ids: [] } });
export function normalizeWellness(w) {
  w = w || {};
  const d = DEFAULTS(), m = w.meals || {};
  return { ...d, ...w, water: { ...d.water, ...w.water }, meals: Object.fromEntries(Object.entries(d.meals).map(([k, v]) => [k, { ...v, ...m[k] }])),
    move: { ...d.move, ...w.move }, sleep: { ...d.sleep, ...w.sleep }, custom: Array.isArray(w.custom) ? w.custom : [], sent: { ...d.sent, ...w.sent } };
}
const minAt = (date, m) => { const x = new Date(date); x.setHours(0, m, 0, 0); return x; };
const TEXT = { breakfast: ['Breakfast', 'Fuel up before the day gets going.'], lunch: ['Lunch', 'A balanced plate keeps energy steady this afternoon.'], dinner: ['Dinner', 'Eat well, then plan tomorrow.'] };
const appliesOn = (c, date, hasClass) => ({ weekdays: ![0, 6].includes(date.getDay()), weekend: [0, 6].includes(date.getDay()), classdays: hasClass })[c.days] ?? true;

// Runs of back-to-back classes (gaps under 15 minutes count as continuous).
export function chains(occ) {
  const out = [];
  for (const o of occ) {
    const c = out[out.length - 1];
    if (c && (o.start - c.end) / 6e4 < 15) { if (o.end > c.end) c.end = o.end; c.mins = (c.end - c.start) / 6e4; }
    else out.push({ start: o.start, end: o.end, mins: (o.end - o.start) / 6e4 });
  }
  return out;
}
// A reminder inside a class waits until the class (and any back-to-back class) ends, plus five minutes.
function hold(at, occ) {
  let eff = at, held = null, moved = true;
  while (moved) { moved = false; for (const o of occ) if (o.start <= eff && eff < o.end) { held ||= o; eff = new Date(o.end.getTime() + 5 * 6e4); moved = true; } }
  return { eff, held };
}
export function remindersOn(data, date) {
  const w = data.wellness, occ = occurrencesOn(data, date), key = ymd(date), out = [];
  const push = (id, kind, title, body, at) => out.push({ id: `${id}@${key}`, kind, title, body, at });
  if (w.water.on) for (let m = toMin(w.water.from), step = Math.max(30, +w.water.every || 120); m <= toMin(w.water.until); m += step) push(`water${m}`, 'water', 'Hydrate', 'Time for a glass of water.', minAt(date, m));
  for (const [k, v] of Object.entries(w.meals)) if (v.on) push(k, 'meal', TEXT[k][0], TEXT[k][1], minAt(date, toMin(v.time)));
  if (w.sleep.on) push('sleep', 'rest', 'Wind down', 'Dim screens and jot down tomorrow’s top three.', minAt(date, toMin(w.sleep.time)));
  for (const c of w.custom) if (c.on !== false && appliesOn(c, date, occ.length > 0)) push(`c${c.id}`, 'custom', c.title, '', minAt(date, toMin(c.time)));
  if (w.move.on) chains(occ).forEach((c, i) => { if (c.mins >= 90) push(`move${i}`, 'move', 'Stretch break', 'A long run of classes. Stand, stretch and look away from screens.', new Date(c.end.getTime() + 2 * 6e4)); });
  return out.map(r => ({ ...r, ...hold(r.at, occ) })).sort((a, b) => a.eff - b.eff);
}
export const glasses = (data, date) => data.wellness.water.log[ymd(date)] || 0;
export function logGlass(data, date, n = 1) {
  const l = data.wellness.water.log, k = ymd(date), keys = Object.keys(l).sort();
  l[k] = Math.max(0, (l[k] || 0) + n);
  while (keys.length > 14) delete l[keys.shift()];
}
// Reminders to notify right now. Never early, never more than 30 minutes late, never twice. Marks them as sent.
export function due(data, now) {
  const w = data.wellness, key = ymd(now), fire = [];
  if (w.sent.date !== key) w.sent = { date: key, ids: [] };
  const todo = remindersOn(data, now), goalMet = glasses(data, now) >= w.water.goal;
  for (const r of todo) {
    if (w.sent.ids.includes(r.id) || now < r.eff || now - r.eff > 30 * 6e4) continue;
    if (r.kind === 'water' && goalMet) continue;
    w.sent.ids.push(r.id);
    fire.push({ title: r.title, body: (r.held ? `After ${r.held.course.name}. ` : '') + r.body });
  }
  const clash = todo.filter(r => r.held && r.kind !== 'water');
  if (w.alert && clash.length && now.getHours() >= 7 && !w.sent.ids.includes('heads-up')) {
    w.sent.ids.push('heads-up');
    fire.push({ title: 'Heads up', body: `${clash[0].title} overlaps ${clash[0].held.course.name}${clash.length > 1 ? ` (+${clash.length - 1} more)` : ''}. It will remind you after class.` });
  }
  return fire;
}
// Over the next two weeks, on which days would a reminder at this time land inside a class?
export function clashes(data, time, preset = 'all', from = new Date()) {
  const hits = [];
  for (let i = 0; i < 14; i++) {
    const d = addDays(from, i), occ = occurrencesOn(data, d);
    if (!appliesOn({ days: preset }, d, occ.length > 0)) continue;
    const at = minAt(d, toMin(time)), o = occ.find(x => x.start <= at && at < x.end);
    if (o) hits.push({ day: d, course: o.course.name });
  }
  return hits;
}
export const clashText = (title, time, hits) => (hits.length
  ? `${title} at ${time} overlaps ${[...new Set(hits.map(x => x.course))].join(', ')} on ${[...new Set(hits.map(x => x.day.toLocaleDateString([], { weekday: 'short' })))].join(', ')}. On those days it is held until the class ends.` : '');
