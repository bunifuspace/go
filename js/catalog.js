// Reads data/catalog.json (hand-edited) and turns it into ready-to-add courses and classes.
import { PAL, toMin } from './timetable.js';

const DAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/, DATE = /^\d{4}-\d\d-\d\d$/;
const str = v => String(v ?? '').trim();
export const same = (a, b) => str(a).toLowerCase() === str(b).toLowerCase();
export const matchesFor = (cat, p) => cat.timetables.filter(t => same(t.university, p.university) && same(t.course, p.course));

export function parseCatalog(raw) {
  const problems = [], timetables = [];
  if (!Array.isArray(raw?.timetables)) return { timetables, problems: ['"timetables" must be a list.'] };
  raw.timetables.forEach((t, i) => {
    const at = `timetables[${i}]${t?.university ? ` (${t.university}, ${t.course || '?'})` : ''}`;
    if (!str(t?.university) || !str(t?.course) || !Array.isArray(t?.courses) || !Array.isArray(t?.classes))
      return problems.push(`${at}: needs university, course, courses[] and classes[].`);
    const id = str(t.id || `${t.university} ${t.course} ${t.label || ''}`).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const courses = [], ids = new Set(), classes = [], seen = new Set();
    t.courses.forEach((c, j) => {
      if (!str(c?.id) || !str(c?.name) || ids.has(str(c.id))) return problems.push(`${at}: courses[${j}] needs a unique id and a name.`);
      ids.add(str(c.id));
      courses.push({ id: `${id}:${str(c.id)}`, name: str(c.name), code: str(c.code), lecturer: str(c.lecturer), room: str(c.room),
        color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : PAL[j % PAL.length], prep: str(c.prep), remind: '', archived: false });
    });
    t.classes.forEach((k, j) => {
      const once = !!str(k?.date), day = typeof k?.day === 'number' ? k.day : DAYS[str(k?.day).slice(0, 3).toLowerCase()];
      const ok = ids.has(str(k?.course)) && TIME.test(str(k?.start)) && TIME.test(str(k?.end)) && (once ? DATE.test(str(k.date)) : Number.isInteger(day) && day >= 0 && day <= 6);
      if (!ok) return problems.push(`${at}: classes[${j}] needs a known course id, start/end as HH:MM, and a day (Mon–Sun) or a date (YYYY-MM-DD).`);
      const start = str(k.start).padStart(5, '0'), end = str(k.end).padStart(5, '0');
      if (toMin(end) <= toMin(start)) return problems.push(`${at}: classes[${j}] ends before it starts.`);
      const cid = `${id}:${str(k.course)}`, key = `${cid}:${once ? str(k.date) : day}:${start}`;
      if (seen.has(key)) return problems.push(`${at}: classes[${j}] duplicates another class.`);
      seen.add(key);
      classes.push({ id: key, courseId: cid, weekly: !once, day: once ? 0 : day, date: once ? str(k.date) : null, start, end, room: str(k.room), skip: [] });
    });
    const s = t.semester, semester = s && DATE.test(str(s.start)) && DATE.test(str(s.end)) ? { start: str(s.start), end: str(s.end) } : null;
    if (s && !semester) problems.push(`${at}: semester needs start and end as YYYY-MM-DD.`);
    classes.forEach(k => { k.semStart = semester?.start ?? ''; k.semEnd = semester?.end ?? ''; });
    timetables.push({ id, university: str(t.university), course: str(t.course), label: str(t.label), semester, courses, classes });
  });
  timetables.sort((a, b) => `${a.university}|${a.course}|${a.label}`.localeCompare(`${b.university}|${b.course}|${b.label}`));
  return { timetables, problems };
}

export async function loadCatalog() {
  try {
    const res = await fetch(new URL('../data/catalog.json', import.meta.url), { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const cat = parseCatalog(await res.json());
    cat.problems.forEach(p => console.warn('[catalog.json]', p));
    return { ...cat, ok: true };
  } catch (e) {
    console.error('[catalog.json] could not be loaded:', e);
    return { timetables: [], problems: ['catalog.json could not be loaded or is not valid JSON.'], ok: false };
  }
}
