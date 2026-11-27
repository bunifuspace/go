// Local coach: turns free time between classes into a timed plan with do/avoid guidance, plus evidence-informed daily tips.
import { toMin } from './timetable.js';
import { chains } from './wellness.js';

const mins = (a, b) => Math.round((b - a) / 6e4);
const MEALS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
const FOCUS = ['Start with the hardest task while your attention is fresh.', 'Set one goal for this sprint and write it down.', 'Close other tabs and put your phone out of reach.', 'Work the problems before looking at any solutions.'];
const GUIDE = {
  'Transit': { do: ['Walk at an easy pace', 'Sip water on the way'], avoid: ['Starting something you can’t finish', 'Scrolling a feed'], why: 'Short gaps work best for resetting, not for starting new work.' },
  'Quick reset': { do: ['Drink a glass of water', 'Look 20 feet away for 20 seconds', 'Recall three ideas without notes'], avoid: ['Opening a long video', 'A sugary snack'], why: 'Retrieval practice strengthens memory more than rereading.' },
  'Focus sprint': { do: ['One task, phone out of reach', '25 minutes on, 5 minutes off', 'Write your goal first'], avoid: ['Multitasking', 'Checking messages mid-sprint'], why: 'Time-boxing lowers the barrier to starting and keeps effort sustainable.' },
  'Focus block': { do: ['Hardest task first', 'Walk for five minutes after each sprint', 'Keep water within reach'], avoid: ['One marathon session', 'Rereading as your only method'], why: 'Breaks and effortful recall protect attention and learning.' },
  'Fuel & focus': { do: ['Eat before you study', 'Pair carbohydrates with protein and fibre', 'Take a short walk after eating'], avoid: ['Skipping the meal', 'A heavy meal right before class'], why: 'Steady energy beats spikes and crashes.' },
  'Deep block': { do: ['Plan two sprints with a real break', 'Get outside for ten minutes', 'Prep for your next class'], avoid: ['Cramming at the last minute', 'Working through the whole window'], why: 'Distributed practice beats cramming.' }
};
export const TIPS = [
  { k: 'learn', t: 'Test yourself', b: 'Close your notes and write what you remember from your last lecture. Recall beats rereading.', why: 'Effortful retrieval strengthens memory.' },
  { k: 'learn', t: 'Space it out', b: 'Review today’s notes for 10 minutes tonight and again in two days.', why: 'Spaced review beats cramming for long-term retention.' },
  { k: 'learn', t: 'Preview before class', b: 'Skim the headings and write three questions. You’ll listen for the answers.', why: 'Questions focus attention and prime what you already know.' },
  { k: 'learn', t: 'Teach it aloud', b: 'Explain a concept to an imaginary classmate. The gaps show what to review.', why: 'Self-explanation exposes weak understanding.' },
  { k: 'learn', t: 'Mix it up', b: 'Alternate problem types in one session. It feels harder and builds transfer.', why: 'Interleaving helps you choose the right method, not just apply one.' },
  { k: 'fuel', t: 'Hydrate early', b: 'Even mild dehydration can dent concentration. Keep a bottle in your bag.', why: 'Small fluid deficits can affect attention and mood.' },
  { k: 'fuel', t: 'Steady fuel', b: 'Pair carbohydrates with protein and fibre for steadier energy through the afternoon.', why: 'Slower digestion smooths out energy.' },
  { k: 'fuel', t: 'Caffeine cut-off', b: 'Caffeine lingers for hours. Try to stop 6 to 8 hours before bed.', why: 'Late caffeine can delay and fragment sleep.' },
  { k: 'move', t: 'Move for five', b: 'A brisk five-minute walk between sessions can restore focus.', why: 'Short activity breaks help attention and mood.' },
  { k: 'move', t: 'The 20-20-20 rule', b: 'Every 20 minutes, look at something 20 feet away for 20 seconds.', why: 'It eases digital eye strain.' },
  { k: 'move', t: 'Posture reset', b: 'Once an hour, stand, roll your shoulders and stretch your neck.', why: 'Breaking up long sitting reduces stiffness.' },
  { k: 'rest', t: 'Protect your sleep', b: 'A regular sleep and wake time supports memory consolidation.', why: 'Sleep helps lock in what you learned.' },
  { k: 'rest', t: 'Write tomorrow down', b: 'Jot your top three priorities before bed to clear your head.', why: 'Offloading tasks can help you fall asleep sooner.' },
  { k: 'rest', t: 'Screens down', b: 'Dim screens 30 to 60 minutes before bed to wind down.', why: 'Evening light and stimulation can delay sleep.' }];

// Free windows today that haven't ended: now -> first class, and between classes.
export function gaps(today, now) {
  const occ = today.filter(o => !o.cancelled), out = [];
  occ.forEach((o, i) => {
    const prev = occ[i - 1] ?? null, s = prev && prev.end > now ? prev.end : now;
    if (o.start > s && mins(s, o.start) >= 5) out.push({ start: s, end: o.start, mins: mins(s, o.start), before: prev, after: o });
  });
  return out;
}
export const nextGap = (today, now) => gaps(today, now).find(g => g.mins >= 10);

// Break a gap into timed steps that always add up to the gap length.
export function plan(g, data) {
  const steps = [];
  let t = g.start.getTime(), left = g.mins, n = 0;
  const add = (m, title, text) => { if (m > 0) { steps.push({ start: new Date(t), end: new Date(t + m * 6e4), mins: m, title, text }); t += m * 6e4; left -= m; } };
  const day0 = new Date(g.start); day0.setHours(0, 0, 0, 0);
  const mealAt = v => day0.getTime() + toMin(v.time) * 6e4;   // a meal the next class would swallow is worth eating before it
  const meal = Object.entries(data.wellness.meals).find(([, v]) => v.on && mealAt(v) >= (g.before?.start?.getTime() ?? g.start.getTime()) && mealAt(v) <= g.end.getTime() + 60 * 6e4);
  if (g.mins < 10) add(g.mins, 'Transit', 'Walk to your next room and sip some water.');
  else {
    if (g.before) add(5, 'Transit & water', 'Walk, refill your bottle, breathe.');
    const reserve = g.after ? 5 : 0;
    if (meal && left - reserve >= 30) add(25, MEALS[meal[0]], mealAt(meal[1]) > g.end ? `${MEALS[meal[0]]} falls during ${g.after.course.name}, so eat now.` : 'Eat something balanced and unhurried. Protein and fibre keep energy steady.');
    while (left - reserve >= 30) { add(25, 'Focus sprint', FOCUS[n++ % FOCUS.length]); add(5, 'Reset', 'Stand, stretch, look 20 feet away for 20 seconds.'); }
    if (left - reserve >= 10) add(left - reserve, 'Light review', g.before ? `Recall three ideas from ${g.before.course.name} without notes.` : 'Skim your notes and list three questions.');
    if (left > 0) add(left, g.after ? `Prep for ${g.after.course.name}` : 'Buffer', g.after ? 'Skim the headings, pack up and take a sip of water.' : 'Leave a little slack. Unscheduled time is useful.');
  }
  const kind = g.mins >= 120 ? 'Deep block' : meal && g.mins >= 40 ? 'Fuel & focus' : g.mins >= 60 ? 'Focus block' : g.mins >= 25 ? 'Focus sprint' : g.mins >= 10 ? 'Quick reset' : 'Transit';
  return { kind, steps, ...GUIDE[kind] };
}
export function rhythm(today) {
  const occ = today.filter(o => !o.cancelled), cs = chains(occ);
  return { n: occ.length, classMins: occ.reduce((s, o) => s + mins(o.start, o.end), 0),
    freeMins: occ.slice(1).reduce((s, o, i) => s + Math.max(0, mins(occ[i].end, o.start)), 0), longest: cs.reduce((a, c) => (!a || c.mins > a.mins ? c : a), null) };
}
// One tip a day, matched to the moment: evening -> rest, midday -> fuel, heavy day -> move, free window -> learn.
export function tipOf({ now, load = 0, gap = null }) {
  const h = now.getHours(), doy = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5);
  const want = h >= 20 ? 'rest' : h >= 11 && h < 14 ? 'fuel' : load >= 240 ? 'move' : gap ? 'learn' : ['learn', 'fuel', 'move', 'rest'][doy % 4];
  const pool = TIPS.filter(x => x.k === want);
  return pool[doy % pool.length];
}
