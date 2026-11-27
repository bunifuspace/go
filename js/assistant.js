// Local rule-based assistant. Swap brief() for a call to your backend later; the dashboard only needs {cur,next,message,tip}.
import { nextStart } from './timetable.js';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const span = m => (m < 60 ? plural(m, 'minute') : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : plural(m / 60, 'hour'));
export function brief(data, today, now, fmt) {
  const cur = today.find(o => o.start <= now && now < o.end);
  const soon = today.find(o => o.start > now);
  const later = soon ? null : nextStart(data, now);
  let message, tip = '';
  if (cur) message = `${cur.course.name} is in progress, with ${span(Math.ceil((cur.end - now) / 6e4))} left.`;
  else if (soon) {
    const m = Math.ceil((soon.start - now) / 6e4);
    message = m <= 30 ? `Your next class starts in ${span(m)}.` : `You have ${span(m)} before your next class.`;
  } else message = today.length ? 'That’s your day complete.' : 'No classes today.';
  if (later) {
    const tomorrow = new Date(now.getTime() + 864e5).toDateString() === later.start.toDateString();
    message += ` Your next class is ${tomorrow ? 'tomorrow' : later.start.toLocaleDateString([], { weekday: 'long' })} at ${fmt(later.start)}.`;
  }
  const after = cur && today[today.indexOf(cur) + 1];
  if (after && after.start - cur.end >= 36e5) tip = `You have a ${span((after.start - cur.end) / 6e4)} break after this class.`;
  return { cur, next: cur || soon || later, message, tip };
}
