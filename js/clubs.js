// Clubs: browse clubs from data/clubs.json, join or leave. A joined club's meetings become locked entries in the timetable.
import { h } from './dom.js';
import { parseCatalog, same } from './catalog.js';
import { PAL, clock, col, conflicts } from './timetable.js';
import { group, section, cell, header, dot } from './ui.js';
import { ok as haptic } from './feel.js';

const str = v => String(v ?? '').trim();
const norm = s => str(s).toLowerCase().replace(/[^a-z0-9]+/g, '-');
const hash = s => [...str(s)].reduce((a, ch) => a + ch.charCodeAt(0), 0);

// A club is validated as a one-course timetable, reusing the catalog parser (times, days, dates, semester).
export function parseClubs(raw) {
  const list = Array.isArray(raw?.clubs) ? raw.clubs : [], key = (c, i) => `club-${str(c?.id) || i}`;
  const cat = parseCatalog({ timetables: list.map((c, i) => ({ id: key(c, i), university: str(c?.university) || '*', course: c?.name, semester: c?.semester,
    courses: [{ id: 'club', name: c?.name, color: c?.color, room: c?.room }], classes: (Array.isArray(c?.meetings) ? c.meetings : []).map(m => ({ ...m, course: 'club' })) })) });
  const by = new Map(cat.timetables.map(t => [t.id, t]));
  const clubs = list.flatMap((c, i) => {
    const t = by.get(norm(key(c, i)));
    if (!t) return [];
    const color = /^#[0-9a-f]{6}$/i.test(str(c.color)) ? c.color : PAL[hash(t.id) % PAL.length];
    return [{ id: t.id, name: str(c.name), category: str(c.category), about: str(c.about), contact: str(c.contact), link: /^https?:\/\//i.test(str(c.link)) ? str(c.link) : '',
      university: str(c.university), course: { ...t.courses[0], color }, meetings: t.classes }];
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { clubs, problems: cat.problems.map(p => p.replace(/timetables\[(\d+)\] \([^,]*, ([^)]*)\)/, 'clubs[$1] ($2)')) };
}
export async function loadClubs() {
  try {
    const res = await fetch(new URL('../data/clubs.json', import.meta.url), { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const out = parseClubs(await res.json());
    out.problems.forEach(p => console.warn('[clubs.json]', p));
    return { ...out, ok: true };
  } catch (e) {
    console.error('[clubs.json] could not be loaded:', e);
    return { clubs: [], problems: ['clubs.json could not be loaded or is not valid JSON.'], ok: false };
  }
}

// Joined clubs live in data.clubs (ids); their meetings are rebuilt from clubs.json as courses/classes flagged `club`.
export function syncClubs(d, { clubs, ok }) {
  if (!ok) return;
  const mine = clubs.filter(c => d.clubs.includes(c.id));
  d.clubs = mine.map(c => c.id);
  d.courses = [...d.courses.filter(c => !c.club), ...mine.map(c => ({ ...c.course, club: c.id }))];
  d.classes = [...d.classes.filter(k => !k.club), ...mine.flatMap(c => c.meetings.map(k => ({ ...k, club: c.id, skip: [] })))];
}
export function joinClub(ui, club) {
  const d = ui.data();
  if (!d.clubs.includes(club.id)) d.clubs.push(club.id);
  syncClubs(d, ui.clubStore()); ui.commit(); ui.render(); haptic();
  const clash = d.classes.filter(k => k.club === club.id && conflicts(d, k).length).length;
  if (clash) ui.say(`Joined ${club.name}. ${clash} meeting${clash === 1 ? ' overlaps' : 's overlap'} with your classes.`);
}
export function leaveClub(ui, id) {
  const d = ui.data(), c = ui.clubStore().clubs.find(x => x.id === id);
  ui.ask(`Leave ${c ? c.name : 'this club'}? Its meetings will be removed from your timetable.`, 'Leave', true).then(yes => {
    if (!yes) return;
    d.clubs = d.clubs.filter(x => x !== id); d.courses = d.courses.filter(x => x.club !== id); d.classes = d.classes.filter(k => k.club !== id);
    ui.commit(); ui.render();
  });
}

const hm = (t, h24) => { const [a, b] = t.split(':').map(Number); return clock(new Date(2000, 0, 1, a, b), h24); };
const slot = (m, h24) => `${m.weekly ? new Date(2024, 0, 7 + m.day).toLocaleDateString([], { weekday: 'short' }) : new Date(`${m.date}T00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' })} ${hm(m.start, h24)}–${hm(m.end, h24)}`;

export function viewClubs(ui) {
  const d = ui.data(), { clubs, ok } = ui.clubStore(), h24 = d.settings.time24, joined = c => d.clubs.includes(c.id);
  const mine = clubs.filter(joined), more = clubs.filter(c => !joined(c) && (!c.university || same(c.university, d.profile.university)));
  const showClub = c => ui.sheet({ title: c.name, sub: c.category,
    rows: [c.about && cell('About', { sub: c.about, cls: 'wrap' }), c.meetings.length ? cell('Meets', { sub: c.meetings.map(m => slot(m, h24)).join(' · '), cls: 'wrap' }) : null,
      c.contact && cell('Contact', { value: c.contact }), c.link && cell('Website', { go: true, onclick: () => window.open(c.link, '_blank', 'noopener') })],
    actions: [joined(c) ? [['Leave club', () => leaveClub(ui, c.id), true]] : [['Join club', () => joinClub(ui, c)]]] });
  const row = c => cell(c.name, { go: true, onclick: () => showClub(c), lead: dot(col(c.course.color)),
    sub: c.meetings.slice(0, 2).map(m => slot(m, h24)).join(' · ') + (c.meetings.length > 2 ? ` +${c.meetings.length - 2}` : '') });
  const cats = [...new Set(more.map(c => c.category || 'More clubs'))].sort();
  const msg = ok === null ? ['Loading…', ''] : ok ? ['No clubs yet', 'Clubs for your university will appear here.'] : ['Clubs unavailable', 'Check your connection and try again.'];
  return [...header('Clubs'),
    ...(mine.length ? section('My clubs', group(mine.map(row))) : []),
    ...cats.flatMap(cat => section(cat, group(more.filter(c => (c.category || 'More clubs') === cat).map(row)))),
    ...(mine.length || more.length ? [] : [h('div', { class: 'empty' }, h('p', { class: 't3' }, msg[0]), h('p', {}, msg[1]))])];
}
