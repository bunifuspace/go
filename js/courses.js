import { h } from './dom.js';
import { uid } from './storage.js';
import { col, PAL } from './timetable.js';
import { group, section, cell, header, plus, dot } from './ui.js';

// ui = context from app.js: { data(), commit(), render(), form(), ask(), sheet(), addCourse() }
export function courseForm(ui, c = {}) {
  const d = ui.data();
  ui.form(c.id ? 'Edit course' : 'New course',
    [[['name', 'Name', 'text', true], ['code', 'Code'], ['lecturer', 'Lecturer'], ['room', 'Room']],
      [['color', 'Color', 'color'], ['remind', 'Reminder (minutes)', 'number']],
      [['prep', 'Preparation note', 'textarea']]],
    { color: PAL[d.courses.length % PAL.length], ...c },
    v => {
      const n = { ...c, id: c.id || uid(), name: v.name.trim(), code: v.code.trim(), lecturer: v.lecturer.trim(), room: v.room.trim(),
        color: v.color, prep: v.prep.trim(), remind: v.remind === '' ? '' : Math.max(0, +v.remind), archived: !!c.archived };
      if (!n.name) return 'Enter a course name.';
      d.courses = c.id ? d.courses.map(k => (k.id === c.id ? n : k)) : [...d.courses, n];
      ui.commit(); ui.render();
    });
}
export async function deleteCourse(ui, c) {
  const d = ui.data(), n = d.classes.filter(k => k.courseId === c.id).length;
  if (!await ui.ask(`Delete ${c.name}${n ? ` and its ${n} scheduled class${n === 1 ? '' : 'es'}` : ''}? This can’t be undone.`, 'Delete', true)) return;
  d.courses = d.courses.filter(k => k.id !== c.id); d.classes = d.classes.filter(k => k.courseId !== c.id);
  ui.commit(); ui.render();
}
export function showCourse(ui, c) {
  ui.sheet({ title: c.name, sub: c.code,
    rows: [c.lecturer && cell('Lecturer', { value: c.lecturer }), c.room && cell('Room', { value: c.room }), Number(c.remind) ? cell('Reminder', { value: `${c.remind} min before` }) : null, c.prep && cell('Prepare', { sub: c.prep, cls: 'wrap' })],
    note: c.core ? 'Core courses come from your programme and can’t be changed.' : '',
    actions: c.core ? [] : [[['Edit course', () => courseForm(ui, c)], [c.archived ? 'Unarchive' : 'Archive', () => { c.archived = !c.archived; ui.commit(); ui.render(); }]],
      [['Delete course', () => deleteCourse(ui, c), true]]] });
}
export function viewCourses(ui) {
  const d = ui.data(), row = c => cell(c.name, { go: true, onclick: () => showCourse(ui, c), lead: dot(col(c.color)), value: c.core ? 'Core' : '', sub: [c.code, c.lecturer].filter(Boolean).join(' · ') });
  const act = d.courses.filter(c => !c.archived && !c.club), arc = d.courses.filter(c => c.archived && !c.club);
  return [...header('Courses'),
    ...(act.length ? section(null, group(act.map(row))) : [h('div', { class: 'empty' }, h('p', { class: 't3' }, 'No courses yet'), h('p', {}, 'Add a course, then place it on your timetable.'))]),
    ...(arc.length ? section('Archived', group(arc.map(row))) : [])];
}
