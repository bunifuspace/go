// Home cards (break plan, hydration, up next, insight) and the Wellness page.
import { h } from './dom.js';
import { uid } from './storage.js';
import { clock } from './timetable.js';
import { span } from './assistant.js';
import { group, section, cell, field, header, when, sw, select, input } from './ui.js';
import { nextGap, plan, rhythm, tipOf } from './coach.js';
import { remindersOn, glasses, logGlass, clashes, clashText } from './wellness.js';
import { ok, bad } from './feel.js';

const KIND = { learn: 'Learn', fuel: 'Fuel', move: 'Move', rest: 'Rest' };
const DAYS = [['all', 'Every day'], ['weekdays', 'Weekdays'], ['weekend', 'Weekends'], ['classdays', 'On class days']];
const fmt = d => x => clock(x, d.settings.time24);

function showPlan(ui, g, p, today) {
  const d = ui.data(), f = fmt(d), r = rhythm(today), sprint = p.steps.some(s => s.title === 'Focus sprint');
  ui.open(h('div', { class: 'sh' }, h('div', { class: 'grow' }, h('h1', { class: 't2' }, p.kind), h('p', { class: 'mute' }, `${f(g.start)}–${f(g.end)} · ${span(g.mins)}`)), ui.btn('Done', () => ui.close(), 'link strong')),
    group(p.steps.map(s => cell(s.title, { sub: s.text, cls: 'wrap', lead: when(s, f) }))),
    sprint ? group(cell('Start a 25-minute focus sprint', { cls: 'act', onclick: () => { ui.close(); ui.startSprint(25, 'One task. Phone away.'); } })) : null,
    ...section('Do', group(p.do.map(x => cell(x)))), ...section('Avoid', group(p.avoid.map(x => cell(x)))),
    r.n > 1 ? section('Your day', group(cell('In class', { value: span(r.classMins) }), cell('Free between classes', { value: span(r.freeMins) }),
      r.longest ? cell('Longest stretch', { value: span(r.longest.mins), sub: `${f(r.longest.start)}–${f(r.longest.end)}` }) : null), p.why) : h('p', { class: 'gf' }, p.why));
}
const showTip = (ui, t) => ui.sheet({ title: t.t, sub: KIND[t.k], rows: [cell('Try this', { sub: t.b, cls: 'wrap' }), cell('Why it works', { sub: t.why, cls: 'wrap' })] });

export function homeCards(ui, today, now) {
  const d = ui.data(), w = d.wellness, f = fmt(d), sp = d.sprint, gap = nextGap(today, now), have = glasses(d, now), goal = w.water.goal;
  const card = (cls, fn, ...kids) => h(fn ? 'button' : 'div', { class: `c2 ${cls}`.trim(), type: fn ? 'button' : null, onclick: fn }, ...kids);
  const nx = remindersOn(d, now).find(r => r.eff > now && !(r.kind === 'water' && have >= goal));
  const tip = tipOf({ now, load: today.reduce((s, o) => s + (o.end - o.start) / 6e4, 0), gap });
  const pct = n => `${Math.min(100, Math.round(n / goal * 100))}%`, fill = h('i', { class: 'fill', style: `height:${pct(have)}` }), num = h('b', {}, `${have}/${goal}`);
  const p = gap ? plan(gap, d) : null;
  return h('div', { class: 'cards' }, [
    sp ? card('focus', null, h('small', {}, 'Focus sprint'), h('b', {}, `${Math.max(1, Math.ceil((sp.end - now) / 6e4))} min`), h('span', {}, sp.label), h('button', { class: 'link', type: 'button', onclick: () => ui.stopSprint() }, 'End sprint')) : null,
    gap ? card('', () => showPlan(ui, gap, p, today), h('small', {}, gap.start <= now ? 'Free now' : `Next break · ${f(gap.start)}`), h('b', {}, p.kind), h('span', {}, `${span(gap.mins)}. ${p.do[0]}.`)) : null,
    card('water', null, fill, h('small', {}, 'Hydration'), num, h('span', {}, have >= goal ? 'Goal reached' : 'glasses today'),
      h('button', { class: 'plus', type: 'button', 'aria-label': 'Log a glass of water', onclick: () => { logGlass(d, now, 1); ui.commit(); ok(); const n = glasses(d, now); num.textContent = `${n}/${goal}`; fill.style.height = pct(n); } })),
    card('', () => ui.go('wellness'), h('small', {}, 'Up next'), nx ? [h('b', {}, nx.title), h('span', {}, nx.held ? `${f(nx.at)} moves to ${f(nx.eff)}, after ${nx.held.course.name}` : f(nx.eff))] : [h('b', {}, 'All set'), h('span', {}, 'No more reminders today')]),
    card('', () => showTip(ui, tip), h('small', {}, 'Insight'), h('b', {}, tip.t), h('span', {}, tip.b))].filter(Boolean));
}
// A one-line warning when a reminder (other than water) will be held for a class today.
export function headsUp(ui, now) {
  const d = ui.data(), f = fmt(d), r = remindersOn(d, now).find(x => x.held && x.kind !== 'water' && x.eff > now);
  return r ? group(cell(`${r.title} overlaps ${r.held.course.name}`, { go: true, cls: 'warn', onclick: () => ui.go('wellness'), sub: `Reminder moves to ${f(r.eff)}` })) : null;
}

const warn = (ui, title, time, days) => { const t = clashText(title, time, clashes(ui.data(), time, days)); if (t) { bad(); ui.say(t); } };
function customForm(ui, c = {}) {
  const d = ui.data(), w = d.wellness;
  ui.form(c.id ? 'Edit reminder' : 'New reminder', [[['title', 'Title', 'text', true], ['time', 'Time', 'time', true], ['days', 'Repeat', 'select', DAYS]]], { days: 'all', time: '09:00', ...c }, v => {
    const n = { ...c, id: c.id || uid(), title: v.title.trim(), time: v.time, days: v.days, on: c.on !== false };
    if (!n.title) return 'Enter a title.';
    w.custom = c.id ? w.custom.map(x => (x.id === c.id ? n : x)) : [...w.custom, n];
    ui.commit(); ui.render();
    setTimeout(() => warn(ui, n.title, n.time, n.days), 60);   // after the form closes
  });
}
export function viewWellness(ui) {
  const d = ui.data(), w = d.wellness, now = new Date(), f = fmt(d), save = () => ui.commit(), have = glasses(d, now);
  const upcoming = remindersOn(d, now).filter(r => r.eff > now && !(r.kind === 'water' && have >= w.water.goal)).slice(0, 5);
  const set = (o, k, after) => v => { if (!v) return; o[k] = v; save(); after?.(); };
  const timeRow = (label, o) => h('div', { class: 'cell' }, h('span', { class: 'k' }, label),
    input(o.time, 'time', set(o, 'time', () => o.on && warn(ui, label, o.time, 'all'))), sw(o.on, e => { o.on = e.target.checked; save(); if (o.on) warn(ui, label, o.time, 'all'); }));
  return [...header('Wellness'),
    ...section('Today', group(cell('Water', { value: `${have} of ${w.water.goal} glasses` }), cell('Add a glass', { cls: 'act', onclick: () => { logGlass(d, now, 1); save(); ok(); ui.render(); } }),
      cell('Remove a glass', { cls: 'act', onclick: () => { logGlass(d, now, -1); save(); ui.render(); } }))),
    ...section('Coming up', group(upcoming.length ? upcoming.map(r => cell(r.title, { lead: h('span', { class: 'when' }, h('b', {}, f(r.eff))), sub: r.held ? `Held until after ${r.held.course.name}` : '', cls: r.held ? 'warn' : '' })) : cell('Nothing else today', { cls: 'quiet' })),
      'Reminders that fall inside a class are held until it ends.'),
    ...section('Hydration', group(field('Remind me', sw(w.water.on, e => { w.water.on = e.target.checked; save(); })),
      field('Every', select(w.water.every, [[60, '1 hour'], [90, '1.5 hours'], [120, '2 hours'], [180, '3 hours']], v => { w.water.every = +v; save(); })),
      field('From', input(w.water.from, 'time', set(w.water, 'from'))), field('Until', input(w.water.until, 'time', set(w.water, 'until'))),
      field('Daily goal', select(w.water.goal, [4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => [n, `${n} glasses`]), v => { w.water.goal = +v; save(); })))),
    ...section('Meals', group(timeRow('Breakfast', w.meals.breakfast), timeRow('Lunch', w.meals.lunch), timeRow('Dinner', w.meals.dinner))),
    ...section('Body and mind', group(field('Movement breaks', sw(w.move.on, e => { w.move.on = e.target.checked; save(); })), timeRow('Wind down', w.sleep)),
      'Movement breaks suggest a stretch after 90 minutes of back-to-back classes.'),
    ...section('Your reminders', group(...w.custom.map(c => cell(c.title, { go: true, sub: `${c.time} · ${DAYS.find(x => x[0] === c.days)?.[1] ?? 'Every day'}`,
      onclick: () => ui.sheet({ title: c.title, sub: c.time, actions: [[['Edit', () => customForm(ui, c)]], [['Delete', () => { w.custom = w.custom.filter(x => x.id !== c.id); save(); ui.render(); }, true]]] }) })),
      cell('Add reminder', { cls: 'act', onclick: () => customForm(ui) }))),
    ...section('Class overlaps', group(field('Alert me', sw(w.alert, e => { w.alert = e.target.checked; save(); }))), 'You’ll get a notification when a reminder is held for a class.')];
}
