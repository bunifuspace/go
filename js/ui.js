// Shared building blocks: inset-grouped lists, rows, large-title headers.
import { h } from './dom.js';

export const group = (...cells) => h('div', { class: 'group' }, cells.flat().filter(Boolean));
export const section = (title, g, foot) => [title ? h('h2', { class: 'gh' }, title) : null, g, foot ? h('p', { class: 'gf' }, foot) : null].filter(Boolean);
// A row: label (+ optional secondary line) on the left, optional value on the right. Tappable when onclick is given.
export const cell = (label, o = {}) => h(o.onclick ? 'button' : 'div',
  { class: ['cell', o.go && 'go', o.cls].filter(Boolean).join(' '), type: o.onclick ? 'button' : null, onclick: o.onclick },
  o.lead, h('span', { class: 'k' }, label, o.sr ? h('span', { class: 'sr' }, `, ${o.sr}`) : null, o.sub ? h('small', {}, o.sub) : null),
  o.value ? h('span', { class: 'v' }, o.value) : null);
export const field = (label, input) => h('label', { class: 'cell' }, h('span', { class: 'k' }, label), input);
export const header = (title, over, action) => [over ? h('p', { class: 'over' }, over) : null, h('div', { class: 'bar' }, h('h1', { class: 'title' }, title), action)].filter(Boolean);
export const plus = (label, fn) => h('button', { class: 'plus', type: 'button', 'aria-label': label, onclick: fn });
export const swatch = c => h('span', { class: 'sw', style: `--c:${c}` });
export const dot = c => h('span', { class: 'dot', style: `--c:${c}` });
export const when = (o, f) => h('span', { class: 'when' }, h('b', {}, f(o.start)), h('small', {}, f(o.end)));
// Controls for settings-style rows. sw passes the event; select and input pass the value.
export const sw = (checked, fn, disabled) => h('input', { type: 'checkbox', class: 'switch', role: 'switch', checked, disabled, onchange: fn });
export const select = (val, opts, fn) => h('select', { onchange: e => fn(e.target.value) }, opts.map(([v, t]) => h('option', { value: v, selected: String(val) === String(v) }, t)));
export const input = (val, type, fn, ph) => h('input', { type, value: val ?? '', placeholder: ph, onchange: e => fn(e.target.value) });
