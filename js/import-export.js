import { h } from "./dom.js";
import { normalize } from "./storage.js";
import { ymd } from "./timetable.js";

export function download(name, text, type = "application/json") {
  const a = h("a", {
    href: URL.createObjectURL(new Blob([text], { type })),
    download: name,
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const exportJSON = (data) =>
  download(`timetable-${ymd(new Date())}.json`, JSON.stringify(data, null, 2));

// Validate -> preview -> merge or replace (both confirmed). Nothing is overwritten silently.
export async function importJSON(ui, file) {
  if (!file) return;
  let inc;
  try {
    inc = JSON.parse(await file.text());
  } catch {
    return ui.say("That file isn’t valid JSON.");
  }
  if (!inc || !Array.isArray(inc.courses) || !Array.isArray(inc.classes))
    return ui.say("That doesn’t look like a timetable backup.");
  const time = /^\d\d:\d\d$/,
    d = ui.data();
  const courses = inc.courses.filter((c) => c && c.id && c.name),
    ids = new Set(courses.map((c) => c.id));
  const classes = inc.classes.filter(
    (k) =>
      k &&
      k.id &&
      ids.has(k.courseId) &&
      time.test(k.start) &&
      time.test(k.end),
  );
  const hc = new Set(d.courses.map((c) => c.id)),
    hk = new Set(d.classes.map((k) => k.id));
  const dup =
    courses.filter((c) => hc.has(c.id)).length +
    classes.filter((k) => hk.has(k.id)).length;
  const bad =
    inc.courses.length + inc.classes.length - courses.length - classes.length;
  ui.open(
    h("h1", {}, "Import backup"),
    h(
      "p",
      {},
      `Found ${courses.length} courses and ${classes.length} classes.` +
        (bad ? ` ${bad} invalid entries will be ignored.` : "") +
        (dup
          ? ` ${dup} already exist; merging keeps your current versions.`
          : ""),
    ),
    h(
      "div",
      { class: "actions" },
      ui.btn("Cancel", () => ui.close(), "btn alt"),
      ui.btn(
        "Merge",
        () => {
          d.courses.push(...courses.filter((c) => !hc.has(c.id)));
          d.classes.push(...classes.filter((k) => !hk.has(k.id)));
          ui.commit();
          ui.close();
          ui.render();
        },
        "btn",
      ),
      ui.btn(
        "Replace",
        async () => {
          if (
            await ui.ask(
              "Replace everything on this device with this backup?",
              "Replace",
              true,
            )
          ) {
            ui.set(
              normalize({
                ...inc,
                courses,
                classes,
                profile: { ...inc.profile, onboarded: true },
              }),
            );
            ui.commit();
            ui.render();
          }
        },
        "btn bad",
      ),
    ),
  );
}

// Calendar export (.ics): weekly classes repeat until the semester end; cancelled dates are excluded. Times are local ("floating").
export function exportICS(data) {
  const z = (s) => String(s).replace(/[-:]/g, ""),
    dt = (date, t) => `${z(date)}T${z(t)}00`,
    esc = (s) =>
      String(s ?? "")
        .replace(/[\\;,]/g, "\\$&")
        .replace(/\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, ""),
    L = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//GoTime//EN",
      "CALSCALE:GREGORIAN",
    ];
  for (const k of data.classes) {
    const c = data.courses.find((x) => x.id === k.courseId);
    if (!c || c.archived) continue;
    let date = k.date;
    if (k.weekly) {
      const d = new Date(
        `${k.semStart || data.settings.semStart || ymd(new Date())}T00:00`,
      );
      d.setDate(d.getDate() + ((k.day - d.getDay() + 7) % 7));
      date = ymd(d);
    }
    const until = k.weekly ? k.semEnd || data.settings.semEnd : "",
      room = k.room || c.room;
    L.push(
      "BEGIN:VEVENT",
      `UID:${String(k.id).replace(/[^\w-]+/g, "-")}@GoTime`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${dt(date, k.start)}`,
      `DTEND:${dt(date, k.end)}`,
      `SUMMARY:${esc(c.name)}`,
      ...(room ? [`LOCATION:${esc(room)}`] : []),
      ...(k.weekly
        ? [
            `RRULE:FREQ=WEEKLY${until ? `;UNTIL=${z(until)}T235959` : ";COUNT=18"}`,
          ]
        : []),
      ...(k.skip || []).map((x) => `EXDATE:${dt(x, k.start)}`),
      "END:VEVENT",
    );
  }
  L.push("END:VCALENDAR");
  download("GoTime.ics", L.join("\r\n"), "text/calendar");
}
