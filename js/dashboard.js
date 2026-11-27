import { h } from './dom.js';
import { firstName } from './storage.js';
import { occurrencesOn, clock, col } from './timetable.js';
import { brief, span } from './assistant.js';
import { group, section, cell, header, swatch, when } from './ui.js';

const short = m => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);

// Hierarchy: greeting > one sentence > next-class countdown > today's list. Lecturer and notes live one tap away.
export function renderHome(data, go, { open = () => {}, now = new Date(), headsUp = null, cards = null } = {}) {
  const f = d => clock(d, data.settings.time24), hr = now.getHours(), name = firstName(data.profile.name);
  const head = header(`${hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'}${name ? ', ' + name : ''}.`,
    now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }));
  if (!data.courses.length || !data.classes.length) {
    const first = !data.courses.length;
    return [...head, h('div', { class: 'empty' },
      h('p', { class: 't3' }, first ? 'Start with a course' : 'Now add a class'),
      h('p', {}, first ? 'Your day appears here once your timetable has content.' : 'Place a course on your timetable to see what’s next.'),
      
      h('button', { class: 'btn', onclick: () => go(first ? 'courses' : 'timetable') }, first ? 'Add a course' : 'Add a class')), cards];
  }
  const today = occurrencesOn(data, now), { cur, next, message } = brief(data, today, now, f);
  const isToday = next && next.start.toDateString() === now.toDateString(), room = o => o.cls.room || o.course.room;
  const hero = next ? h('button', { class: 'hero', type: 'button', onclick: () => open(next) },
    h('small', {}, cur ? 'Now' : isToday ? 'Next class' : `Next class · ${next.start.toLocaleDateString([], { weekday: 'long' })}`),
    h('span', { class: 'count' }, cur ? `${short(Math.ceil((cur.end - now) / 6e4))} left` : isToday ? `in ${short(Math.ceil((next.start - now) / 6e4))}` : f(next.start)),
    h('b', {}, next.course.name),
    h('span', {}, [`${f(next.start)}–${f(next.end)}`, room(next)].filter(Boolean).join(' · ')),
    next.course.prep ? h('small', { class: 'prep' }, next.course.prep) : null) : null;

  const total = today.reduce((s, o) => s + (o.end - o.start) / 6e4, 0);
  let gap = 0, after;
  today.forEach((o, i) => { const n = today[i + 1]; if (n && (n.start - o.end) / 6e4 > gap) { gap = (n.start - o.end) / 6e4; after = o; } });
  const summary = `You have ${today.length} class${today.length === 1 ? '' : 'es'} today, ${span(total)} in total` + (gap >= 45 ? `, with a ${span(gap)} break after ${after.course.name}.` : '.');
  const status = o => (now >= o.end ? 'done' : now >= o.start ? 'live' : '');
  const sr = { done: 'finished', live: 'in progress', '': '' };
  const list = today.length ? section('Today', group(today.map(o => cell(o.course.name, { go: true, onclick: () => open(o), cls: status(o), sr: sr[status(o)],
    lead: [when(o, f), swatch(col(o.course.color))], sub: [o.course.club ? 'Club' : '', room(o)].filter(Boolean).join(' · ') }))), summary) : [];
  const notes = [...new Map(today.filter(o => o.course.prep && o !== next).map(o => [o.course.id, o])).values()].slice(0, 2);
  const rem = notes.length ? section('Remember', group(notes.map(o => cell(o.course.name, { sub: o.course.prep, cls: 'wrap' })))) : [];
  return [...head, h('p', { class: 'sub' }, message), hero, headsUp, cards, ...list, ...rem];
}
