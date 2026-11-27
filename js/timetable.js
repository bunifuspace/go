export const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toMin = t => { const [a, b] = String(t).split(':').map(Number); return a * 60 + b; };
export const col = c => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#0071e3');
export const clock = (d, h24) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: h24 ? 'h23' : 'h12' });
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const weekStart = (d, first) => { const x = addDays(d, -((d.getDay() - first + 7) % 7)); x.setHours(0, 0, 0, 0); return x; };
const at = (d, t) => { const x = new Date(d); x.setHours(0, toMin(t), 0, 0); return x; };
export const dayOf = c => (c.weekly ? c.day : new Date(`${c.date}T00:00`).getDay());

// Classes happening on a date. Weekly classes respect semester dates; `skip` holds cancelled/moved dates.
export function occurrencesOn(data, date, keepCancelled = false) {
  const key = ymd(date), { semStart, semEnd } = data.settings;
  return data.classes
    .filter(c => { if (!c.weekly) return c.date === key; const lo = c.semStart || semStart, hi = c.semEnd || semEnd; return c.day === date.getDay() && (!lo || key >= lo) && (!hi || key <= hi); })
    .map(cls => ({ cls, key, course: data.courses.find(k => k.id === cls.courseId), start: at(date, cls.start), end: at(date, cls.end), cancelled: (cls.skip || []).includes(key) }))
    .filter(o => o.course && !o.course.archived && (keepCancelled || !o.cancelled))
    .sort((a, b) => a.start - b.start);
}
export function conflicts(data, cls) {
  return data.classes.filter(o => o.id !== cls.id && dayOf(o) === dayOf(cls) && (o.weekly || cls.weekly || o.date === cls.date)
    && toMin(o.start) < toMin(cls.end) && toMin(cls.start) < toMin(o.end));
}
export function nextStart(data, now, horizon = 14) {
  for (let i = 0; i < horizon; i++) {
    const o = occurrencesOn(data, addDays(now, i)).find(x => x.start > now);
    if (o) return o;
  }
  return null;
}
export const PAL = ['#0071e3', '#34c759', '#ff9500', '#af52de', '#ff3b30', '#5ac8fa', '#ff2d55'];
