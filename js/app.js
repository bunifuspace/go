import { load, save, uid, reset, firstName } from "./storage.js";
import { h } from "./dom.js";
import { renderHome } from "./dashboard.js";
import {
  occurrencesOn,
  conflicts,
  weekStart,
  addDays,
  ymd,
  clock,
  toMin,
  col,
} from "./timetable.js";
import { check, enable, supported } from "./reminders.js";
import { span } from "./assistant.js";
import { viewCourses, courseForm } from "./courses.js";
import { exportJSON, exportICS, importJSON } from "./import-export.js";
import { loadCatalog, matchesFor, same } from "./catalog.js";
import {
  group,
  section,
  cell,
  field,
  header,
  plus,
  swatch,
  when,
} from "./ui.js";
import { setHaptics, tap, ok, shake } from "./feel.js";
import { viewAdmin } from "./admin.js";
import { loadClubs, viewClubs, syncClubs, leaveClub } from "./clubs.js";
import { homeCards, headsUp, viewWellness } from "./wellness-ui.js";

const TABS = [
  "home",
  "timetable",
  "courses",
  "clubs",
  "settings",
  "wellness",
  "admin",
];
const $ = (id) => document.getElementById(id);
const view = $("view"),
  dlg = $("dlg"),
  nav = $("nav"),
  act = $("act"),
  lead = $("lead"),
  mq = matchMedia("(prefers-color-scheme: dark)");
const hashTab = () => {
  const t = location.hash.slice(1);
  return TABS.includes(t) ? t : null;
};
let data = load(),
  tab = hashTab() || "home",
  day = new Date(),
  installEvt = null,
  catalog = { timetables: [], problems: [], ok: false };
const ready = loadCatalog().then((c) => {
  catalog = c;
});
let clubStore = { clubs: [], problems: [], ok: null };
const clubsReady = loadClubs().then((c) => {
  clubStore = c;
});
setHaptics(data.settings.haptics !== false);

// ---- Dialogs: sheets (details, forms, actions) and alerts (confirmations) ----
const btn = (t, fn, cls = "link") =>
  h("button", { class: cls, type: "button", onclick: fn }, t);
const show = (kind, ...k) => {
  dlg.className = kind;
  dlg.replaceChildren(...k.flat().filter(Boolean));
  if (!dlg.open) dlg.showModal();
};
const open = (...k) => show("sheet", ...k);
const alertBox = (msg, buttons) =>
  show(
    "alert",
    h("p", { class: "t3" }, msg),
    h("div", { class: "acts" }, buttons),
  );
const say = (msg) => alertBox(msg, [btn("OK", () => dlg.close(), "ab strong")]);
const ask = (msg, okText = "Confirm", danger = false) =>
  new Promise((res) => {
    const done = (v) => () => {
      dlg.close();
      res(v);
    };
    alertBox(msg, [
      btn("Cancel", done(false), "ab"),
      btn(okText, done(true), "ab strong" + (danger ? " danger" : "")),
    ]);
  });
const commit = () => {
  if (!save(data))
    say(
      "Your changes couldn’t be saved. Storage may be full or blocked in this browser.",
    );
};
const theme = () => {
  const t = data.settings.theme;
  document.documentElement.dataset.theme =
    t === "system" ? (mq.matches ? "dark" : "light") : t;
};
// The current page lives in the URL hash, so a refresh stays where you were.
const go = (t) => {
  tab = t;
  history.replaceState(null, "", `#${t}`);
  render();
  scrollTo(0, 0);
  view.focus({ preventScroll: true });
};

let deferredInstallPrompt = null;

const installBtn = document.getElementById("installBtn");

function updateInstallButton(installed) {
  if (!installBtn) return;

  if (installed) {
    installBtn.textContent = "Installed";
    installBtn.disabled = true;
    installBtn.classList.add("installed");
  } else {
    installBtn.textContent = "Install GoTime";
    installBtn.disabled = false;
    installBtn.classList.remove("installed");
  }
}

// Detect existing installation
function checkInstallation() {
  const isInstalled =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  if (isInstalled) {
    updateInstallButton(true);
  }
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
});

async function installGoTime() {
  if (!deferredInstallPrompt) return;

  deferredInstallPrompt.prompt();

  const result = await deferredInstallPrompt.userChoice;

  if (result.outcome === "accepted") {
    updateInstallButton(true);
  }

  deferredInstallPrompt = null;
}

window.addEventListener("appinstalled", () => {
  updateInstallButton(true);
});

checkInstallation();

// Detail sheet: a few facts, then grouped actions (destructive ones last, in their own group).
function sheet({ title, sub, rows = [], actions = [], note }) {
  const r = rows.filter(Boolean);
  open(
    h(
      "div",
      { class: "sh" },
      h(
        "div",
        { class: "grow" },
        h("h1", { class: "t2" }, title),
        sub ? h("p", { class: "mute" }, sub) : null,
      ),
      btn("Done", () => dlg.close(), "link strong"),
    ),
    r.length ? group(r) : null,
    note ? h("p", { class: "gf" }, note) : null,
    ...actions
      .map((g) => g.filter(Boolean))
      .filter((g) => g.length)
      .map((g) =>
        group(
          g.map(([label, fn, danger]) =>
            cell(label, {
              cls: danger ? "danger" : "act",
              onclick: () => {
                dlg.close();
                fn();
              },
            }),
          ),
        ),
      ),
  );
}
// Form sheet. groups: [[ [name, label, type='text', opts], ... ], ...]; onSave returns an error string or nothing.
function form(title, groups, vals, onSave) {
  const input = ([name, label, type = "text", opts]) =>
    type === "textarea"
      ? h(
          "label",
          { class: "cell col" },
          h("span", { class: "k" }, label),
          h(
            "textarea",
            { name, rows: 3, placeholder: "Optional" },
            vals[name] ?? "",
          ),
        )
      : field(
          label,
          type === "select"
            ? h(
                "select",
                { name },
                opts.map(([v, t]) =>
                  h(
                    "option",
                    { value: v, selected: String(vals[name]) === String(v) },
                    t,
                  ),
                ),
              )
            : h("input", {
                name,
                type,
                value: vals[name] ?? "",
                required: opts === true,
                placeholder:
                  type === "text"
                    ? opts === true
                      ? "Required"
                      : "Optional"
                    : type === "number"
                      ? "Default"
                      : null,
              }),
        );
  const f = h(
    "form",
    {},
    h(
      "div",
      { class: "sh fh" },
      btn("Cancel", () => dlg.close()),
      h("h1", { class: "t3" }, title),
      h("button", { class: "link strong" }, "Save"),
    ),
    ...groups.map((g) => group(g.map(input))),
    h("p", { class: "err", role: "alert" }),
  );
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = await onSave(Object.fromEntries(new FormData(f)));
    if (err) {
      f.querySelector(".err").textContent = err;
      shake(f);
    } else {
      ok();
      dlg.close();
    }
  });
  open(f);
  return f;
}
const ui = {
  data: () => data,
  set: (d) => {
    data = d;
    theme();
  },
  commit,
  render: () => render(),
  form,
  ask,
  say,
  open,
  btn,
  sheet,
  close: () => dlg.close(),
  clubStore: () => clubStore,
  go,
  startSprint,
  stopSprint,
};

// ---- Core courses: a read-only mirror of catalog.json for the student's programme ----
function syncCore(force) {
  const packs = matchesFor(catalog, data.profile);
  if (!catalog.ok || (!packs.length && !force)) return; // never wipe core data because the catalog failed to load
  const cs = packs.flatMap((t) => t.courses),
    ks = packs.flatMap((t) => t.classes),
    cid = new Set(cs.map((c) => c.id)),
    kid = new Set(ks.map((k) => k.id));
  data.courses = [
    ...data.courses.filter((c) => !c.core && !cid.has(c.id)),
    ...cs.map((c) => ({ ...c, core: true })),
  ];
  data.classes = [
    ...data.classes.filter((k) => !k.core && !kid.has(k.id)),
    ...ks.map((k) => ({ ...k, core: true, skip: [] })),
  ];
}
// University and course of study as dropdowns fed by catalog.json; "Other…" accepts anything not listed.
function programme(p, onChange = () => {}) {
  const OTHER = "__other__",
    unis = [...new Set(catalog.timetables.map((t) => t.university))];
  const coursesOf = (u) => [
    ...new Set(
      catalog.timetables
        .filter((t) => same(t.university, u))
        .map((t) => t.course),
    ),
  ];
  const selU = h("select", {}),
    selC = h("select", {}),
    txtU = h("input", {
      placeholder: "Type your university",
      autocomplete: "off",
    }),
    txtC = h("input", { placeholder: "Type your course", autocomplete: "off" });
  const rows = [
    field("University", selU),
    field("University name", txtU),
    field("Course of study", selC),
    field("Course name", txtC),
  ];
  const none = !unis.length,
    list = () =>
      !none && selU.value && selU.value !== OTHER ? coursesOf(selU.value) : [];
  const fill = (s, items, cur) => {
    s.replaceChildren(
      h("option", { value: "", disabled: true }, "Choose…"),
      ...items.map((v) => h("option", { value: v }, v)),
      h("option", { value: OTHER }, "Other…"),
    );
    s.value = items.find((v) => same(v, cur)) ?? (cur ? OTHER : "");
  };
  const sync = () => {
    const other = none || selU.value === OTHER,
      listed = !none && !!selU.value && !other;
    rows[0].hidden = none;
    rows[1].hidden = !other;
    rows[2].hidden = !listed;
    rows[3].hidden = !(other || (listed && selC.value === OTHER));
  };
  txtU.value = p.university || "";
  txtC.value = p.course || "";
  fill(selU, unis, p.university);
  fill(selC, list(), p.course);
  sync();
  selU.addEventListener("change", () => {
    fill(selC, list(), "");
    sync();
    onChange();
  });
  selC.addEventListener("change", () => {
    sync();
    onChange();
  });
  [txtU, txtC].forEach((t) => t.addEventListener("change", onChange));
  const get = () => ({
    university: (none || selU.value === OTHER ? txtU.value : selU.value).trim(),
    course: (rows[3].hidden ? selC.value : txtC.value).trim(),
  });
  return { rows, get };
}

// ---- Classes ----
function classForm(cls = {}) {
  const mine = data.courses.filter((c) => !c.archived && !c.club);
  if (!mine.length)
    return ask(
      "Add a course first. Every class belongs to a course.",
      "Go to Courses",
    ).then((yes) => yes && go("courses"));
  const days = [1, 2, 3, 4, 5, 6, 0].map((d) => [
    d,
    new Date(2024, 0, 7 + d).toLocaleDateString([], { weekday: "long" }),
  ]);
  let warned = false;
  const fm = form(
    cls.id ? "Edit class" : "New class",
    [
      [
        ["courseId", "Course", "select", mine.map((c) => [c.id, c.name])],
        [
          "repeat",
          "Repeats",
          "select",
          [
            ["weekly", "Every week"],
            ["once", "One time"],
          ],
        ],
        ["day", "Day", "select", days],
        ["date", "Date", "date"],
      ],
      [
        ["start", "Starts", "time", true],
        ["end", "Ends", "time", true],
        ["room", "Room"],
      ],
    ],
    {
      courseId: cls.courseId,
      repeat: cls.weekly === false ? "once" : "weekly",
      day: cls.day ?? day.getDay(),
      date: cls.date ?? ymd(day),
      start: cls.start ?? "09:00",
      end: cls.end ?? "10:00",
      room: cls.room ?? "",
    },
    (v) => {
      if (toMin(v.end) <= toMin(v.start))
        return "End time must be after the start time.";
      const weekly = v.repeat === "weekly";
      if (!weekly && !v.date) return "Choose a date for a one-time class.";
      const n = {
        ...cls,
        id: cls.id || uid(),
        courseId: v.courseId,
        weekly,
        day: +v.day,
        date: weekly ? null : v.date,
        start: v.start,
        end: v.end,
        room: v.room.trim(),
        skip: cls.skip || [],
      };
      const hit = conflicts(data, n);
      if (hit.length && !warned) {
        warned = true;
        return `Overlaps ${hit.map((c) => data.courses.find((k) => k.id === c.courseId)?.name).join(", ")}. Tap Save again to keep both.`;
      }
      data.classes = cls.id
        ? data.classes.map((c) => (c.id === cls.id ? n : c))
        : [...data.classes, n];
      commit();
      render();
    },
  );
  const sync = () => {
    const w = fm.elements.repeat.value === "weekly";
    fm.elements.day.closest("label").hidden = !w;
    fm.elements.date.closest("label").hidden = w;
  };
  fm.elements.repeat.addEventListener("change", sync);
  sync();
}
// Move one occurrence without touching the recurring class: skip that date, add a one-time class.
function moveForm(o) {
  form(
    "Move class",
    [
      [
        ["date", "New date", "date", true],
        ["start", "Starts", "time", true],
        ["end", "Ends", "time", true],
        ["room", "Room"],
      ],
    ],
    { date: o.key, start: o.cls.start, end: o.cls.end, room: o.cls.room },
    (v) => {
      if (toMin(v.end) <= toMin(v.start))
        return "End time must be after the start time.";
      o.cls.skip = [...(o.cls.skip || []), o.key];
      data.classes.push({
        id: uid(),
        courseId: o.cls.courseId,
        weekly: false,
        day: 0,
        date: v.date,
        start: v.start,
        end: v.end,
        room: v.room.trim(),
        skip: [],
      });
      commit();
      render();
    },
  );
}
const toggle = (o) => {
  const s = o.cls.skip || [];
  o.cls.skip = o.cancelled ? s.filter((k) => k !== o.key) : [...s, o.key];
  commit();
  render();
};
async function delClass(c) {
  if (
    !(await ask(
      c.weekly
        ? "Delete this class and every weekly occurrence?"
        : "Delete this class?",
      "Delete",
      true,
    ))
  )
    return;
  data.classes = data.classes.filter((k) => k.id !== c.id);
  commit();
  render();
}
function showClass(o) {
  const f = (d) => clock(d, data.settings.time24),
    c = o.course,
    k = o.cls,
    room = k.room || c.room;
  sheet({
    title: c.name,
    sub: [
      c.code,
      o.start.toLocaleDateString([], {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    ]
      .filter(Boolean)
      .join(" · "),
    rows: [
      cell("Time", {
        value: `${f(o.start)}–${f(o.end)} · ${span((o.end - o.start) / 6e4)}`,
      }),
      room && cell("Room", { value: room }),
      c.lecturer && cell("Lecturer", { value: c.lecturer }),
      o.cancelled && cell("Status", { value: "Cancelled" }),
      c.prep && cell("Prepare", { sub: c.prep, cls: "wrap" }),
    ],
    note: k.core
      ? "Core classes come from your programme and can’t be changed."
      : k.club
        ? "This meeting comes from the club. Leave the club to remove it."
        : "",
    actions: k.core
      ? []
      : k.club
        ? [[["Leave club", () => leaveClub(ui, k.club), true]]]
        : [
            [
              ["Edit class", () => classForm(k)],
              k.weekly && !o.cancelled
                ? ["Move this class", () => moveForm(o)]
                : null,
              [
                o.cancelled ? "Restore this class" : "Cancel this class",
                () => toggle(o),
              ],
            ],
            [["Delete class", () => delClass(k), true]],
          ],
  });
}
function viewTimetable() {
  const f = (d) => clock(d, data.settings.time24),
    long = { weekday: "long", day: "numeric", month: "long" };
  const ws = weekStart(day, data.settings.weekStart),
    occ = occurrencesOn(data, day, true),
    today = ymd(new Date());
  const clash = (o) =>
    !o.cancelled &&
    occ.some(
      (x) => x !== o && !x.cancelled && x.start < o.end && o.start < x.end,
    );
  const step = (n) => () => {
    day = addDays(day, n);
    render();
  };
  const strip = h(
    "div",
    { class: "week", role: "group", "aria-label": "Days of the week" },
    Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((d) =>
      h(
        "button",
        {
          type: "button",
          class: ymd(d) === today ? "today" : null,
          "aria-pressed": String(ymd(d) === ymd(day)),
          "aria-label": d.toLocaleDateString([], long),
          onclick: () => {
            day = d;
            render();
            view.querySelector("[aria-pressed=true]").focus();
          },
        },
        h("span", {}, d.toLocaleDateString([], { weekday: "narrow" })),
        h("b", {}, d.getDate()),
        occurrencesOn(data, d).length ? h("i") : null,
      ),
    ),
  );
  const row = (o) =>
    cell(o.course.name, {
      go: true,
      onclick: () => showClass(o),
      lead: [when(o, f), swatch(col(o.course.color))],
      cls: o.cancelled ? "done" : "",
      sub: o.cancelled
        ? "Cancelled"
        : [
            o.course.club ? "Club" : "",
            o.cls.room || o.course.room,
            clash(o) ? "Overlaps another class" : "",
          ]
            .filter(Boolean)
            .join(" · "),
    });
  return [
    ...header("Timetable"),
    h(
      "div",
      { class: "mrow" },
      h(
        "b",
        {},
        day.toLocaleDateString([], { month: "long", year: "numeric" }),
      ),
      h("span", { class: "grow" }),
      ymd(day) !== today
        ? btn("Today", () => {
            day = new Date();
            render();
          })
        : null,
      h("button", {
        class: "step prev",
        type: "button",
        "aria-label": "Previous week",
        onclick: step(-7),
      }),
      h("button", {
        class: "step",
        type: "button",
        "aria-label": "Next week",
        onclick: step(7),
      }),
    ),
    strip,
    ...section(
      day.toLocaleDateString([], long),
      group(
        occ.length ? occ.map(row) : cell("Nothing scheduled", { cls: "quiet" }),
      ),
    ),
  ];
}

// ---- First launch: details before anything else; choosing a course loads its core timetable ----
function onboarding() {
  const p = data.profile,
    prog = programme(p);
  const f = h(
    "form",
    {},
    h("h1", { class: "title" }, "Welcome to GoTime"),
    h(
      "p",
      { class: "sub" },
      "Choose your course and your timetable loads automatically. Your details stay on this device.",
    ),
    h("div", { class: "gap" }),
    group(
      field(
        "First name",
        h("input", {
          name: "name",
          value: firstName(p.name),
          required: true,
          autocomplete: "given-name",
          placeholder: "Required",
        }),
      ),
      ...prog.rows,
    ),
    h("p", { class: "err", role: "alert" }),
    h("button", { class: "btn" }, "Continue"),
  );
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = firstName(new FormData(f).get("name")),
      { university, course } = prog.get();
    if (!name || !university || !course) {
      f.querySelector(".err").textContent =
        "Enter your name and choose your university and course.";
      shake(f);
      return;
    }
    data.profile = { ...p, name, university, course, onboarded: true };
    const hit = matchesFor(catalog, data.profile)[0];
    if (hit) {
      data.profile.university = hit.university;
      data.profile.course = hit.course;
    } // use the catalog's spelling
    syncCore(true);
    commit();
    ok();
    go("home");
  });
  return [f];
}

// ---- Settings: grouped rows, switches for on/off, destructive action alone at the bottom ----
function viewSettings() {
  const s = data.settings,
    p = data.profile;
  const bind =
    (o, k, parse = (x) => x) =>
    (e) => {
      o[k] = parse(e.target.value);
      commit();
      theme();
    };
  const sel = (o, k, opts, parse) =>
    h(
      "select",
      { onchange: bind(o, k, parse) },
      opts.map(([v, t]) =>
        h("option", { value: v, selected: String(o[k]) === String(v) }, t),
      ),
    );
  const inp = (o, k, type = "text", parse, ph) =>
    h("input", {
      type,
      value: o[k] ?? "",
      placeholder: ph,
      onchange: bind(o, k, parse),
    });
  const sw = (checked, fn, disabled) =>
    h("input", {
      type: "checkbox",
      class: "switch",
      role: "switch",
      checked,
      disabled,
      onchange: fn,
    });
  const pick = h("input", {
    type: "file",
    accept: "application/json,.json",
    hidden: true,
    onchange: (e) => {
      importJSON(ui, e.target.files[0]);
      e.target.value = "";
    },
  });
  const prog = programme(p, () => {
    const { university, course } = prog.get();
    if (!university || !course) return;
    Object.assign(p, { university, course });
    const hit = matchesFor(catalog, p)[0];
    if (hit) {
      p.university = hit.university;
      p.course = hit.course;
    }
    syncCore(true);
    commit();
    ok();
  });
  const mins = [...new Set([5, 10, 15, 25, 30, 45, 60, s.remind])]
    .sort((a, b) => a - b)
    .map((m) => [m, `${m} min before`]);
  const toggleNotify = async (e) => {
    if (e.target.checked) {
      s.notify = (await enable()) === "granted";
      if (!s.notify) {
        e.target.checked = false;
        say(
          "Notifications aren’t allowed for this site. You can change that in your browser settings.",
        );
      }
    } else s.notify = false;
    commit();
  };
  return [
    ...header("Settings"),
    ...section(
      "Profile",
      group(
        field("First name", inp(p, "name", "text", firstName, "Required")),
        ...prog.rows,
      ),
      "Choosing your course loads its core courses automatically.",
    ),
    ...section(
      "Preferences",
      group(
        field(
          "Time format",
          sel(
            s,
            "time24",
            [
              [true, "24-hour"],
              [false, "12-hour"],
            ],
            (v) => v === "true",
          ),
        ),
        field(
          "Week starts on",
          sel(
            s,
            "weekStart",
            [
              [1, "Monday"],
              [0, "Sunday"],
              [6, "Saturday"],
            ],
            Number,
          ),
        ),
        field(
          "Appearance",
          sel(s, "theme", [
            ["system", "System"],
            ["light", "Carolina"],
            ["dark", "Go"],
          ]),
        ),
        field(
          "Haptic feedback",
          sw(s.haptics !== false, (e) => {
            s.haptics = e.target.checked;
            setHaptics(s.haptics);
            commit();
          }),
        ),
      ),
    ),
    ...section(
      "Semester",
      group(
        field("Starts", inp(s, "semStart", "date")),
        field("Ends", inp(s, "semEnd", "date")),
      ),
      "Applies to classes you add yourself. Core classes follow your programme’s dates.",
    ),
    ...section(
      "Reminders",
      group(
        field("Notifications", sw(s.notify, toggleNotify, !supported())),
        field("Remind me", sel(s, "remind", mins, Number)),
        cell("Wellness reminders", { go: true, onclick: () => go("wellness") }),
      ),
      supported()
        ? "Reminders arrive while the app is open or running in the background."
        : "This browser doesn’t support notifications.",
    ),
    ...section(
      "Data",
      group(
        cell("Export backup", { onclick: () => exportJSON(data) }),
        cell("Export to calendar", { onclick: () => exportICS(data) }),
        cell("Import backup", { onclick: () => pick.click() }),
        installEvt
          ? cell("Install app", {
              onclick: async () => {
                installEvt.prompt();
                await installEvt.userChoice;
                installEvt = null;
                render();
              },
            })
          : null,
      ),
      "Everything is stored on this device only.",
    ),
    ...section(
      "Staff",
      group(
        cell("Import timetables", { go: true, onclick: () => go("admin") }),
      ),
      "For authorized staff only.",
    ),
    pick,
    ...section(
      null,
      group(
        cell("About", {
          cls: "center",
          onclick: () => {
            window.open("./about", "_blank", "noopener,noreferrer");
          },
        }),
      ),
    ),
    ...section(
      null,
      group(
        cell("Install GoTime", {
          cls: "act center",
          onclick: () => {
            installGoTime();
          },
        }),
      ),
    ),
    ...section(
      null,
      group(
        cell("Erase all data", {
          cls: "danger center",
          onclick: async () => {
            if (
              await ask(
                "Erase all courses, classes and settings from this device? Export a backup first if you might need them.",
                "Erase",
                true,
              )
            ) {
              reset();
              data = load();
              theme();
              render();
            }
          },
        }),
      ),
    ),
  ];
}

// ---- Focus sprint: a timed single-task block, shown on Home and ended with a nudge ----
function startSprint(mins, label) {
  data.sprint = { end: Date.now() + mins * 6e4, label };
  commit();
  ok();
  render();
}
function stopSprint() {
  data.sprint = null;
  commit();
  render();
}

function render() {
  const done = data.profile.onboarded,
    app = done || tab === "admin",
    i = ["home", "timetable", "courses", "clubs", "settings"].indexOf(
      tab === "wellness" ? "settings" : tab,
    );
  nav.hidden = !app;
  document.body.classList.toggle("setup", !app);
  nav.classList.toggle("off", i < 0);
  if (i >= 0 && nav.style.getPropertyValue("--i") !== String(i)) {
    nav.style.setProperty("--i", i);
    nav.classList.add("moving");
    setTimeout(() => nav.classList.remove("moving"), 180);
  }
  nav
    .querySelectorAll("button")
    .forEach((b) =>
      b.dataset.tab === (tab === "wellness" ? "settings" : tab)
        ? b.setAttribute("aria-current", "page")
        : b.removeAttribute("aria-current"),
    );
  const add = {
    timetable: () => plus("Add class", () => classForm()),
    courses: () => plus("Add course", () => courseForm(ui)),
  }[tab];
  act.replaceChildren(...(done && add ? [add()] : []));
  lead.replaceChildren(
    ...(["wellness", "admin"].includes(tab)
      ? [btn("‹ Settings", () => go("settings"), "link")]
      : []),
  );
  const views = {
    home: () => {
      const now = new Date();
      return renderHome(data, go, {
        now,
        open: showClass,
        headsUp: headsUp(ui, now),
        cards: homeCards(ui, occurrencesOn(data, now), now),
      });
    },
    timetable: viewTimetable,
    courses: () => viewCourses(ui),
    clubs: () => viewClubs(ui),
    wellness: () => viewWellness(ui),
    settings: viewSettings,
    admin: viewAdmin,
  };
  view.replaceChildren(
    ...[].concat(app ? views[tab]() : onboarding()).filter(Boolean),
  );
}

nav.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) go(b.dataset.tab);
});
document.addEventListener("click", (e) => {
  if (e.target.closest("button,summary,select,label.cell")) tap();
});
mq.addEventListener("change", theme);
addEventListener(
  "scroll",
  () => document.body.classList.toggle("scrolled", scrollY > 8),
  { passive: true },
);
addEventListener("hashchange", () => {
  const t = hashTab();
  if (t && t !== tab) go(t);
});
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvt = e;
  if (tab === "settings") render();
});
setInterval(() => {
  if (check(data)) commit();
  if (tab === "home" && data.profile.onboarded && !dlg.open) render();
}, 30000);
(async () => {
  theme();
  if (!data.profile.onboarded) await ready;
  render();
  if (check(data)) commit();
  Promise.all([ready, clubsReady]).then(() => {
    if (data.profile.onboarded) {
      syncCore();
      syncClubs(data, clubStore);
      commit();
      if (!dlg.open) render();
    }
  }); // refresh core courses from the catalog
})();
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("sw.js").catch(() => {});
