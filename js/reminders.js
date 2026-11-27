// Notifications fire only while the page or an installed app is running; swap in Web Push later via a backend.
import { occurrencesOn } from './timetable.js';
import { due } from './wellness.js';
import { ok } from './feel.js';
const sent = new Set();
export const supported = () => 'Notification' in window;
export async function enable() { return supported() ? Notification.requestPermission() : 'unsupported'; }
const allowed = data => data.settings.notify && supported() && Notification.permission === 'granted';
async function notify(title, body) {
  try { const reg = await navigator.serviceWorker?.ready; if (reg) return await reg.showNotification(title, { body, icon: 'assets/icons/icon-192.png' }); } catch { /* fall through */ }
  try { new Notification(title, { body }); } catch { /* unsupported */ }
}
// Returns true when stored state changed (sprint finished, wellness reminders marked as sent) so the caller can save.
export function check(data, now = new Date()) {
  let changed = false;
  if (data.sprint && now.getTime() >= data.sprint.end) {
    data.sprint = null; changed = true; ok();
    if (allowed(data)) notify('Sprint complete', 'Take five: water, stretch, look away from the screen.');
  }
  if (!allowed(data)) return changed;
  for (const o of occurrencesOn(data, now)) {   // cancelled classes are already excluded
    const lead = Number(o.course.remind) || data.settings.remind, mins = (o.start - now) / 6e4, id = o.cls.id + o.key;
    if (mins > 0 && mins <= lead && !sent.has(id)) {
      sent.add(id);
      notify(o.course.name, `Starts in ${Math.ceil(mins)} min${o.cls.room || o.course.room ? ' · ' + (o.cls.room || o.course.room) : ''}${o.course.prep ? '. ' + o.course.prep : ''}`);
    }
  }
  for (const f of due(data, now)) { notify(f.title, f.body); changed = true; }
  return changed;
}
