// Staff page: unlock with an access code, import a timetable spreadsheet, download a merged data/catalog.json.
// A static site cannot truly authenticate: the code only keeps casual users out. Publishing still needs write access to the repo.
import { h } from "./dom.js";
import { group, section, cell, field, header } from "./ui.js";
import { parseCatalog } from "./catalog.js";
import { pad } from "./timetable.js";
import { download } from "./import-export.js";
import { ok, shake } from "./feel.js";

const enc = new TextEncoder(),
  hex = (b) =>
    [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const slug = (s) =>
  String(s)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
export async function derive(code, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(code),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return hex(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: enc.encode(salt),
        iterations: 150000,
      },
      key,
      256,
    ),
  );
}
const getJSON = async (name) => {
  try {
    const r = await fetch(new URL(`../data/${name}`, import.meta.url), {
      cache: "no-cache",
    });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
};

// ---- Reading spreadsheets without libraries: .xlsx is a zip of XML files, .csv is plain text ----
const u16 = (b, o) => b[o] | (b[o + 1] << 8),
  u32 = (b, o) =>
    (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
async function unzip(buf) {
  const b = new Uint8Array(buf),
    files = {};
  let e = b.length - 22;
  while (e >= 0 && u32(b, e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("this is not an .xlsx file");
  let p = u32(b, e + 16);
  for (let n = u16(b, e + 10); n > 0; n--) {
    const nl = u16(b, p + 28),
      off = u32(b, p + 42),
      size = u32(b, p + 20),
      start = off + 30 + u16(b, off + 26) + u16(b, off + 28);
    files[new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl))] = {
      method: u16(b, p + 10),
      raw: b.subarray(start, start + size),
    };
    p += 46 + nl + u16(b, p + 30) + u16(b, p + 32);
  }
  return files;
}
const inflate = async (f) =>
  !f
    ? ""
    : f.method === 0
      ? new TextDecoder().decode(f.raw)
      : new Response(
          new Blob([f.raw])
            .stream()
            .pipeThrough(new DecompressionStream("deflate-raw")),
        ).text();
export async function readXlsx(file) {
  const z = await unzip(await file.arrayBuffer()),
    xml = async (n) =>
      new DOMParser().parseFromString(await inflate(z[n]), "application/xml");
  const shared = z["xl/sharedStrings.xml"]
    ? [...(await xml("xl/sharedStrings.xml")).getElementsByTagName("si")].map(
        (si) =>
          [...si.getElementsByTagName("t")].map((t) => t.textContent).join(""),
      )
    : [];
  const names = Object.keys(z)
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
  const sheets = [];
  for (const n of names) {
    const rows = [];
    for (const r of (await xml(n)).getElementsByTagName("row")) {
      const cells = [];
      for (const c of r.getElementsByTagName("c")) {
        const t = c.getAttribute("t"),
          v = c.getElementsByTagName("v")[0]?.textContent ?? "",
          ref = c.getAttribute("r");
        const i = ref
          ? [...ref.replace(/\d+/g, "")].reduce(
              (a, ch) => a * 26 + ch.charCodeAt(0) - 64,
              0,
            ) - 1
          : cells.length;
        cells[i] =
          t === "s"
            ? (shared[+v] ?? "")
            : t === "inlineStr"
              ? [...c.getElementsByTagName("t")]
                  .map((x) => x.textContent)
                  .join("")
              : v;
      }
      rows.push(Array.from(cells, (x) => x ?? ""));
    }
    sheets.push(rows);
  }
  if (!sheets.length) throw new Error("no worksheets found");
  return sheets;
}
export function parseCsv(text) {
  const rows = [];
  let row = [],
    cur = "",
    q = false;
  const t = text.replace(/^\ufeff/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cur);
      cur = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else cur += c;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

// ---- Spreadsheet rows -> catalog.json structure ----
const toTime = (v) => {
  v = String(v ?? "").trim();
  const n = Number(v);
  if (v && n > 0 && n < 1) {
    const m = Math.round(n * 1440);
    return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
  } // Excel stores times as day fractions
  const m = v.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap]m)?$/i);
  if (!m) return v;
  let hr = +m[1];
  if (m[3]) hr = (hr % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0);
  return `${pad(hr)}:${m[2]}`;
};
const toDate = (v) => {
  v = String(v ?? "").trim();
  let m;
  if (/^\d{5}(\.\d+)?$/.test(v))
    return new Date(Date.UTC(1899, 11, 30 + Math.floor(+v)))
      .toISOString()
      .slice(0, 10); // Excel date serial
  if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)))
    return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)))
    return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return v;
};
const ALIAS = {
  university: ["university", "institution"],
  course: ["course", "programme", "program", "course of study"],
  label: ["label", "year", "level", "semester"],
  code: ["code", "unit code", "course code", "module code"],
  unit: ["unit", "unit name", "module", "subject", "course unit", "unit title"],
  lecturer: ["lecturer", "instructor", "teacher"],
  day: ["day", "weekday"],
  start: ["start", "start time", "from"],
  end: ["end", "end time", "to"],
  room: ["room", "venue", "location", "hall"],
  date: ["date", "one-time date"],
  prep: ["note", "notes", "prep", "preparation"],
  semStart: ["semester start", "sem start", "term start"],
  semEnd: ["semester end", "sem end", "term end"],
};
const norm = (s) =>
  String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
export function rowsToCatalog(sheets) {
  const problems = [],
    packs = new Map(),
    filled = (r) => r.some((c) => String(c ?? "").trim());
  sheets.forEach((rows, si) => {
    const hi = rows.findIndex(filled);
    if (hi < 0) return;
    const at = {};
    rows[hi].forEach((c, i) => {
      for (const [k, names] of Object.entries(ALIAS))
        if (at[k] == null && names.includes(norm(c))) at[k] = i;
    });
    const miss = ["university", "course", "start", "end"].filter(
      (k) => at[k] == null,
    );
    if (at.unit == null && at.code == null) miss.push("unit name");
    if (at.day == null && at.date == null) miss.push("day");
    if (miss.length)
      return problems.push(
        `Sheet ${si + 1}: missing column(s): ${miss.join(", ")}.`,
      );
    rows.slice(hi + 1).forEach((r, ri) => {
      if (!filled(r)) return;
      const g = (k) => (at[k] == null ? "" : String(r[at[k]] ?? "").trim());
      const uni = g("university"),
        crs = g("course"),
        code = g("code"),
        name = g("unit") || code,
        label = g("label");
      if (!uni || !crs || !name)
        return problems.push(
          `Sheet ${si + 1}, row ${hi + ri + 2}: needs university, course and unit.`,
        );
      const id = slug(`${uni} ${crs} ${label}`),
        p = packs.get(id) ?? {
          id,
          university: uni,
          course: crs,
          label,
          units: new Map(),
          classes: [],
          semester: null,
        };
      packs.set(id, p);
      const key = slug(code || name),
        u = p.units.get(key) ?? { id: key, name, code, lecturer: "", prep: "" };
      u.lecturer ||= g("lecturer");
      u.prep ||= g("prep");
      p.units.set(key, u);
      p.classes.push({
        course: key,
        ...(g("date") ? { date: toDate(g("date")) } : { day: g("day") }),
        start: toTime(g("start")),
        end: toTime(g("end")),
        room: g("room"),
      });
      if (!p.semester && g("semStart"))
        p.semester = { start: toDate(g("semStart")), end: toDate(g("semEnd")) };
    });
  });
  const clean = (o) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v));
  return {
    problems,
    timetables: [...packs.values()].map((p) => ({
      id: p.id,
      university: p.university,
      course: p.course,
      ...clean({ label: p.label }),
      ...(p.semester ? { semester: p.semester } : {}),
      courses: [...p.units.values()].map(clean),
      classes: p.classes.map(clean),
    })),
  };
}
const tkey = (t) =>
  [t.university, t.course, t.label ?? ""]
    .map((x) => String(x).trim().toLowerCase())
    .join("|");
export const mergeCatalog = (old, add) => {
  const m = new Map(old.map((t) => [tkey(t), t]));
  add.forEach((t) => m.set(tkey(t), { ...t, id: m.get(tkey(t))?.id ?? t.id }));
  return [...m.values()];
};

// ---- Page ----
export const TEMPLATE =
  "University,Course,Label,Unit code,Unit name,Lecturer,Day,Start,End,Room,Date,Note,Semester start,Semester end\r\n" +
  "Example University,BSc Example Studies,Year 1 Semester 2,EX 101,Introduction to Examples,Dr. A. Lecturer,Mon,09:00,11:00,LT 1,,Bring your laptop,2027-01-18,2027-05-21\r\n";

async function importFile(f, res) {
  if (!f) return;
  const show = (...k) => res.replaceChildren(...k.flat().filter(Boolean));
  show(h("p", { class: "gf" }, "Reading…"));
  try {
    const sheets = f.name.toLowerCase().endsWith(".csv")
      ? [parseCsv(await f.text())]
      : await readXlsx(f);
    const got = rowsToCatalog(sheets),
      old = (await getJSON("catalog.json"))?.timetables ?? [],
      merged = mergeCatalog(old, got.timetables);
    const problems = [
      ...new Set([
        ...got.problems,
        ...parseCatalog({ timetables: merged }).problems,
      ]),
    ];
    const text = JSON.stringify({ timetables: merged }, null, 2),
      total = (k) =>
        String(got.timetables.reduce((s, t) => s + t[k].length, 0));
    show(
      section(
        "Preview",
        group(
          cell("Timetables found", { value: String(got.timetables.length) }),
          cell("Units", { value: total("courses") }),
          cell("Class meetings", { value: total("classes") }),
          cell("Issues", {
            value: String(problems.length),
            cls: problems.length ? "danger" : "",
          }),
        ),
        problems.length
          ? problems.slice(0, 4).join(" ") +
              (problems.length > 4 ? ` …and ${problems.length - 4} more.` : "")
          : "Looks good. Timetables with the same university, course and label are replaced; the rest are kept.",
      ),
      h(
        "button",
        {
          class: "btn",
          onclick: () => {
            download("catalog.json", text);
            ok();
          },
        },
        "Download catalog.json",
      ),
      h(
        "button",
        {
          class: "btn alt",
          onclick: () => navigator.clipboard?.writeText(text).then(ok),
        },
        "Copy JSON",
      ),
      h(
        "p",
        { class: "gf" },
        "Replace data/catalog.json in your repository with this file and redeploy. Students get it the next time they open the app.",
      ),
    );
  } catch (e) {
    show(
      h(
        "p",
        { class: "err", role: "alert" },
        `Couldn’t read that file: ${e.message}`,
      ),
    );
    shake(res);
  }
}

export function viewAdmin() {
  if (!globalThis.crypto?.subtle)
    return [
      ...header("Staff"),
      h("p", { class: "sub" }, "Staff tools need a secure (https) connection."),
    ];
  const box = h("div", {}),
    out = (el) => box.replaceChildren(...[].concat(el).filter(Boolean));
  const secret = (ph) =>
    h("input", { type: "password", placeholder: ph, autocomplete: "off" });
  let cfg = null;
  const setup = () => {
    const a = secret("New access code"),
      b = secret("Repeat code"),
      msg = h("p", { class: "err", role: "alert" });
    return [
      ...section(
        null,
        group(field("Code", a), field("Repeat", b)),
        "No access code yet. Create one, save the file as data/admin.json in your repository, then redeploy. Use a long passphrase.",
      ),
      msg,
      h(
        "button",
        {
          class: "btn",
          onclick: async () => {
            if (a.value.length < 8 || a.value !== b.value) {
              msg.textContent =
                "Use 8 or more characters and repeat them exactly.";
              return shake(box);
            }
            const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
            download(
              "admin.json",
              JSON.stringify(
                { salt, hash: await derive(a.value, salt) },
                null,
                2,
              ),
            );
            ok();
            msg.className = "gf";
            msg.textContent = "Saved. Put it in data/admin.json and redeploy.";
          },
        },
        "Create admin.json",
      ),
    ];
  };
  const gate = () => {
    const a = secret("Access code"),
      msg = h("p", { class: "err", role: "alert" });
    const unlock = async () => {
      if ((await derive(a.value, cfg.salt)) === cfg.hash) {
        sessionStorage.setItem("ut:staff", "1");
        ok();
        out(tools());
      } else {
        msg.textContent = "That code isn’t right.";
        shake(box);
      }
    };
    a.addEventListener("keydown", (e) => {
      if (e.key === "Enter") unlock();
    });
    return [
      ...section(
        null,
        group(field("Access code", a)),
        "For authorized staff who publish timetables.",
      ),
      msg,
      h("button", { class: "btn", onclick: unlock }, "Unlock"),
    ];
  };
  const tools = () => {
    const res = h("div", {}),
      file = h("input", {
        type: "file",
        accept: ".xlsx,.csv",
        hidden: true,
        onchange: (e) => {
          importFile(e.target.files[0], res);
          e.target.value = "";
        },
      });
    return [
      ...section(
        "Import timetables",
        group(
          cell("Choose Excel file", { go: true, onclick: () => file.click() }),
          cell("Download CSV template", {
            go: true,
            onclick: () =>
              download("GoTime-template.csv", TEMPLATE, "text/csv"),
          }),
        ),
        "One row per class meeting. Open the template in Excel to see the columns, save it as .xlsx, then choose it here.",
      ),
      file,
      res,
      ...section(
        null,
        group(
          cell("Lock staff tools", {
            cls: "center act",
            onclick: () => {
              sessionStorage.removeItem("ut:staff");
              out(gate());
            },
          }),
        ),
      ),
    ];
  };
  (async () => {
    cfg = await getJSON("admin.json");
    out(
      !cfg?.hash || !cfg?.salt
        ? setup()
        : sessionStorage.getItem("ut:staff") === "1"
          ? tools()
          : gate(),
    );
  })();
  return [...header("Staff"), box];
}
