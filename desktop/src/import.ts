/** Works out what an imported file holds. Pure functions; nothing here saves anything. */
import { addDays, isDate } from "../../app/lib/hours";
import { type Due, nextDate, type Private, type Repeat, saveDue, weekStart } from "./private";
import type { CalEvent, Task } from "./state";
import type { RoomId } from "./worlds/worlds";

export type Kind = "calendar" | "tasks" | "journal" | "bills" | "bank";

export interface Page { day: string | null; text: string }

/** One file, read but not yet understood. Exactly one of the last four is set. */
export interface Source {
  name: string;
  /** The day the file was last changed, for journal pages that don't say. */
  modified: string;
  text?: string;
  table?: string[][];
  ics?: string;
  /** The calendar came from a web link with this id. */
  link?: string;
  pages?: Page[];
}

/* ---------- Dates and money ---------- */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const made = (y: number, m: number, d: number): string | null => {
  const s = `${y < 100 ? y + 2000 : y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isDate(s) && new Date(`${s}T00:00:00Z`).getUTCDate() === d ? s : null;
};
/** The app runs on college time, so imported times do too. */
export const ZONE = "America/New_York";
export const localDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(d);

const TIME = String.raw`(?:,?\s+(?:at\s+)?\d{1,2}:\d{2}.*)?`;
const NUMBERS = new RegExp(String.raw`^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})${TIME}$`, "i");
const WORDS = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const MONTH_FIRST = new RegExp(String.raw`^${WORDS}\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})${TIME}$`, "i");
const DAY_FIRST = new RegExp(String.raw`^(\d{1,2})(?:st|nd|rd|th)?[\s-]+${WORDS}[,\s-]+(\d{4})${TIME}$`, "i");

/** A whole date with its year, or null. Never guesses at "Friday" or "Jan 5". */
export function readDate(input: string, dayFirst = false): string | null {
  const s = input.trim().replace(/^(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s+/i, "");
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ](.*))?$/.exec(s);
  if (m) {
    // A time with a zone can land on a different day here.
    if (m[4] && /(?:Z|[+-]\d{2}:?\d{2})$/.test(m[4])) {
      const at = new Date(s.replace(" ", "T").replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
      if (!Number.isNaN(at.getTime())) return localDate(at);
    }
    return made(+m[1], +m[2], +m[3]);
  }
  m = /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(s);
  if (m) return made(+m[1], +m[2], +m[3]);
  m = NUMBERS.exec(s);
  if (m) return dayFirst ? made(+m[3], +m[2], +m[1]) : made(+m[3], +m[1], +m[2]);
  m = MONTH_FIRST.exec(s);
  if (m) return made(+m[3], MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)) + 1, +m[2]);
  m = DAY_FIRST.exec(s);
  if (m) return made(+m[3], MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)) + 1, +m[1]);
  return null;
}

/** Excel keeps dates as a count of days. */
const serialDate = (s: string) => (/^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 73050 ? new Date(Math.floor(+s) * 86_400_000 - 2_209_161_600_000).toISOString().slice(0, 10) : null);

/** Reads a whole column the same way, so 13/02 and 05/02 in one file agree. */
export function readDates(cells: string[]): (string | null)[] {
  const dayFirst = cells.some((c) => +(/^\s*(\d{1,2})[/.-]\d{1,2}[/.-]\d/.exec(c)?.[1] ?? 0) > 12);
  return cells.map((c) => readDate(c, dayFirst) ?? serialDate(c.trim()));
}

/** Cents, keeping the sign: "-$12.50", "(12.50)", "12.50-", "1,200". */
export function readAmount(input: string): number | null {
  const s = input.replace(/[\s,$]|USD/gi, "");
  const m = /^(\()?([+-])?(\d*\.?\d+|\d+\.)(-)?(\))?$/.exec(s);
  if (!m) return null;
  return Math.round(Number(m[3]) * 100) * (m[1] || m[2] === "-" || m[4] ? -1 : 1);
}

/* ---------- Tables ---------- */

export function parseTable(text: string): string[][] {
  const first = text.slice(0, 5000);
  const count = (c: string) => first.split(c).length;
  const sep = ["\t", ";", ","].sort((a, b) => count(b) - count(a))[0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}

/** Column names we know, best first. */
const KNOWN = {
  name: ["content", "task name", "task", "title", "subject", "summary", "bill", "bill name", "payee", "merchant", "merchant name", "transaction description", "description", "original description", "name", "to do", "todo", "item", "memo", "details", "what"],
  date: ["due date", "due", "date due", "next due", "deadline", "transaction date", "trans date", "trans. date", "start date", "date", "posted date", "posting date", "post date", "when"],
  amount: ["amount", "amount (usd)", "transaction amount", "cost", "price", "payment", "total"],
  out: ["debit", "withdrawal", "withdrawals", "money out", "debit amount", "withdrawal amount"],
  in: ["credit", "deposit", "deposits", "money in", "credit amount", "deposit amount"],
  often: ["frequency", "repeat", "repeats", "recurring", "how often", "billing cycle", "cycle"],
  done: ["status", "completed", "complete", "is completed", "done", "completed at", "completed time", "date completed", "completion date", "completed date"],
  type: ["type"],
  time: ["start time"],
  end: ["end date"],
  place: ["location", "place"],
};
type Field = keyof typeof KNOWN;
export type Columns = Partial<Record<Field, number>>;

export interface Table { head: string[]; rows: string[][]; cols: Columns }

const plain = (s: string) => s.toLowerCase().replace(/[\s_]+/g, " ").trim();
const ALL_KNOWN = new Set(Object.values(KNOWN).flat());

/** Finds the header row, skipping any title lines above it, then which column is which. */
export function readTable(raw: string[][]): Table {
  const at = raw.slice(0, 15).findIndex((r) => r.filter((c) => ALL_KNOWN.has(plain(c))).length >= 2 || (r.length === 1 && ALL_KNOWN.has(plain(r[0]))));
  const width = Math.max(0, ...raw.map((r) => r.length));
  const cols: Columns = {};
  if (at >= 0) {
    const head = raw[at];
    for (const f of Object.keys(KNOWN) as Field[]) {
      const found = KNOWN[f].map((k) => head.findIndex((h) => plain(h) === k)).find((i) => i >= 0);
      if (found !== undefined) cols[f] = found;
    }
    return { head: Array.from({ length: width }, (_, i) => head[i] || `Column ${i + 1}`), rows: raw.slice(at + 1), cols };
  }
  // No header: go by what's in the columns.
  const column = (i: number) => raw.slice(0, 50).map((r) => r[i] ?? "").filter(Boolean);
  const all = Array.from({ length: width }, (_, i) => i);
  const mostly = (i: number, ok: (s: string) => boolean) => { const c = column(i); return c.length > 0 && c.filter(ok).length >= c.length * 0.9; };
  cols.date = all.find((i) => mostly(i, (s) => readDate(s) !== null || readDate(s, true) !== null));
  cols.amount = all.find((i) => i !== cols.date && mostly(i, (s) => readAmount(s) !== null));
  const length = (i: number) => column(i).join("").length / Math.max(1, column(i).length);
  cols.name = all.filter((i) => i !== cols.date && i !== cols.amount).sort((a, b) => length(b) - length(a))[0];
  return { head: all.map((i) => `Column ${i + 1}`), rows: raw, cols };
}

/* ---------- What is it? ---------- */

const BOX = /^\s*(?:[-*•+]|\d+[.)])?\s*(?:\[( |x|X)?\]|([☐☑✓✔✅]))\s+/;
const BULLET = /^\s*(?:[-*•+]|\d+[.)])\s+/;
const heading = (line: string) => (line.length > 45 ? null : readDate(line.replace(/^[#*_\s]+|[*_:\s]+$/g, "")));
const dayInName = (name: string) => { const m = /(\d{4})[-_. ]?(\d{2})[-_. ]?(\d{2})/.exec(name); return m && made(+m[1], +m[2], +m[3]); };

export function kindOf(s: Source): Kind {
  if (s.ics !== undefined) return /BEGIN:VEVENT/i.test(s.ics) || !/BEGIN:VTODO/i.test(s.ics) ? "calendar" : "tasks";
  if (s.pages) return "journal";
  if (s.table) {
    const { cols, head } = readTable(s.table);
    if (cols.date !== undefined && plain(head[cols.date]) === "start date" && cols.name !== undefined && (cols.time !== undefined || cols.end !== undefined)) return "calendar";
    if (cols.out !== undefined || cols.in !== undefined) return "bank";
    if (cols.amount !== undefined) return cols.often !== undefined || cols.date === undefined || /due/i.test(head[cols.date]) ? "bills" : "bank";
    return "tasks";
  }
  const lines = (s.text ?? "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.some((l) => BOX.test(l))) return "tasks";
  if (dayInName(s.name) || lines.some((l) => heading(l))) return "journal";
  return lines.length > 1 && lines.reduce((n, l) => n + l.length, 0) / lines.length < 90 ? "tasks" : "journal";
}

export const kindsFor = (s: Source): Kind[] => (s.ics !== undefined ? (/BEGIN:VEVENT/i.test(s.ics) && /BEGIN:VTODO/i.test(s.ics) ? ["calendar", "tasks"] : [kindOf(s)]) : s.pages ? ["journal"] : s.table ? ["tasks", "bills", "bank", "calendar"] : ["tasks", "journal"]);

/* ---------- To-dos ---------- */

export interface Todo { text: string; date: string | null; }
export interface Todos { items: Todo[]; done: number }
const DONE = /^(x|yes|true|1|2|done|completed?|finished|closed|archived|-1|✓|✔)$/i;

export function readTodos(s: Source, pick?: Columns): Todos {
  if (!s.table) {
    const lines = (s.text ?? "").split(/\r?\n/).filter((l) => l.trim());
    let done = 0;
    const items: Todo[] = [];
    for (const l of lines) {
      const b = BOX.exec(l);
      if (b && (/x/i.test(b[1] ?? "") || /[☑✓✔✅]/.test(b[2] ?? ""))) done++;
      else {
        const text = l.replace(BOX, "").replace(BULLET, "").replace(/^#+\s+/, "").trim();
        if (text) items.push({ text, date: null });
      }
    }
    return { items, done };
  }
  const { rows, cols: found, head } = readTable(s.table);
  const cols = { ...found, ...pick };
  const isTask = cols.type !== undefined && rows.some((r) => plain(r[cols.type!] ?? "") === "task") ? (r: string[]) => plain(r[cols.type!] ?? "") === "task" : () => true;
  const doneCols = head.flatMap((h, i) => (KNOWN.done.includes(plain(h)) ? [i] : []));
  const dates = cols.date === undefined ? [] : readDates(rows.map((r) => r[cols.date!] ?? ""));
  let done = 0;
  const items: Todo[] = [];
  rows.forEach((r, i) => {
    const text = cols.name === undefined ? "" : (r[cols.name] ?? "").replace(/\s*\n\s*/g, " ").trim();
    if (!text || !isTask(r)) return;
    if (doneCols.some((c) => DONE.test(r[c] ?? "") || readDate(r[c] ?? ""))) return void done++;
    // A date we can't read, like "every Friday", stays in the words so it isn't lost.
    const said = cols.date === undefined ? "" : (r[cols.date] ?? "");
    items.push({ text: said && !dates[i] ? `${text} (${said})` : text, date: dates[i] ?? null });
  });
  return { items, done };
}

export const asTask = (t: Todo, room: RoomId | null, today: string, how: { sort: boolean; overdueToday: boolean }, id: string): Task => {
  const date = t.date && t.date < today ? (how.overdueToday ? today : null) : t.date;
  return { id, text: t.text, personId: null, unitId: null, room, min: 10, part: null, status: how.sort && !date ? "inbox" : "todo", remindOn: date };
};

/* ---------- Journal ---------- */

/** Splits a file wherever a line is nothing but a date. */
export function readPages(s: Source): Page[] {
  if (s.pages) return s.pages;
  const pages: Page[] = [{ day: dayInName(s.name), text: "" }];
  for (const line of (s.text ?? "").split(/\r?\n/)) {
    const day = heading(line);
    if (day) pages.push({ day, text: "" });
    else pages.at(-1)!.text += `${line}\n`;
  }
  return pages.map((p) => ({ ...p, text: p.text.trim() })).filter((p) => p.text);
}

/** One entry per day, in the order they came. */
export function joinPages(pages: { day: string; text: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of pages) out[p.day] = out[p.day] ? `${out[p.day]}\n\n${p.text}` : p.text;
  return out;
}

/* ---------- Bills and bank history ---------- */

const OFTEN: [RegExp, Repeat][] = [[/^(week|1w)/, "week"], [/^(month|1m|every month)/, "month"], [/^(year|annual|1y)/, "year"], [/^(once|one|none|no$|never)/, "once"]];
export type NewDue = Omit<Due, "day">;

export function readBills(s: Source, today: string, id: () => string, pick?: Columns): { bills: NewDue[]; skipped: number } {
  const { rows, cols: found } = readTable(s.table ?? []);
  const cols = { ...found, ...pick };
  const dates = readDates(rows.map((r) => (cols.date === undefined ? "" : r[cols.date] ?? "")));
  let skipped = 0;
  const bills: NewDue[] = [];
  rows.forEach((r, i) => {
    const name = cols.name === undefined ? "" : (r[cols.name] ?? "").trim();
    if (!name || !dates[i]) return void skipped++;
    const often = cols.often === undefined ? "month" : OFTEN.find(([re]) => re.test(plain(r[cols.often!] ?? "")))?.[1] ?? "month";
    const amount = cols.amount === undefined ? null : readAmount(r[cols.amount] ?? "");
    const due = often === "once" ? dates[i]! : catchUp(dates[i]!, often, today);
    bills.push({ id: id(), room: "money", name: name.slice(0, 200), amount: amount === null ? null : Math.abs(amount), due, repeat: often, trial: false, last: null });
  });
  return { bills, skipped };
}

const catchUp = (from: string, repeat: Repeat, today: string) => {
  let due = from;
  const day = Number(from.slice(8));
  while (due < today) due = nextDate({ repeat, day }, due);
  return due;
};

export interface Spend { on: string; what: string; amount: number }
export interface Bank { spending: Spend[]; rows: number; skipped: number }

/** Money going out. Banks disagree on whether that's negative, so it goes by which sign is most common. */
export function readBank(s: Source, swap = false, pick?: Columns): Bank {
  const { rows, cols: found } = readTable(s.table ?? []);
  const cols = { ...found, ...pick };
  const get = (r: string[], c?: number) => (c === undefined ? "" : r[c] ?? "");
  const dates = readDates(rows.map((r) => get(r, cols.date)));
  const split = cols.out !== undefined && pick?.amount === undefined;
  let skipped = 0;
  const all: Spend[] = [];
  rows.forEach((r, i) => {
    const out = split ? readAmount(get(r, cols.out)) : null;
    const came = split ? readAmount(get(r, cols.in)) : null;
    const amount = split ? (out ? -Math.abs(out) : came ? Math.abs(came) : null) : readAmount(get(r, cols.amount));
    if (!dates[i] || amount === null) return void skipped++;
    all.push({ on: dates[i]!, what: get(r, cols.name).replace(/\s+/g, " ").trim(), amount });
  });
  const negatives = all.filter((x) => x.amount < 0).length;
  const sign = (split || negatives >= all.length / 2 ? -1 : 1) * (swap ? -1 : 1);
  return { spending: all.map((x) => ({ ...x, amount: x.amount * sign })).filter((x) => x.amount > 0), rows: all.length, skipped };
}

/** The first two real words, so a store's changing codes and numbers don't split it up. */
const STATE = /^(a[klrz]|c[aot]|d[ce]|fl|ga|hi|i[adln]|k[sy]|la|m[adeinost]|n[cdehjmvy]|o[hkr]|pa|ri|s[cd]|t[nx]|ut|v[at]|w[aivy])$/;
const merchant = (what: string) =>
  what.toLowerCase().replace(/\b(pos|debit|card|purchase|recurring|payment|ach|web|autopay|online|checkcard|visa|ppd|id|tst|sq|inc|llc|www|com|net)\b/g, " ")
    .split(/[^a-z0-9&'’]+/).filter((w) => w.length > 1 && !/\d/.test(w)).filter((w, i) => !i || !STATE.test(w)).slice(0, 2).join(" ");
const titled = (s: string) => s.replace(/(^|\s)\S/g, (c) => c.toUpperCase());

const EVERY: [Repeat, number, number, number][] = [["week", 6, 8, 4], ["month", 26, 35, 3], ["year", 355, 375, 2]];

/** Charges that keep coming back on a schedule, with when each is next due. */
export function findBills(spending: Spend[], today: string, id: () => string): NewDue[] {
  const groups = new Map<string, Spend[]>();
  for (const s of spending) {
    const key = merchant(s.what);
    if (key) groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const newest = spending.reduce((d, s) => (s.on > d ? s.on : d), "");
  const bills: NewDue[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.on.localeCompare(b.on));
    const gaps = list.slice(1).map((s, i) => (Date.parse(s.on) - Date.parse(list[i].on)) / 86_400_000);
    const same = Math.max(...list.map((s) => s.amount)) <= Math.min(...list.map((s) => s.amount)) * 1.1;
    const fit = EVERY.find(([every, lo, hi, least]) => gaps.every((g) => g >= lo && g <= hi) && (list.length >= least || (every === "month" && list.length === 2 && list[0].amount === list[1].amount)) && (every === "month" || same));
    const last = list.at(-1)!;
    // Stopped a while before the file ends? Probably canceled.
    if (!fit || !gaps.length || addDays(last.on, Math.round(fit[2] * 1.3)) < newest) continue;
    bills.push({ id: id(), room: "money", name: titled(key), amount: last.amount, due: catchUp(nextDate({ repeat: fit[0], day: Number(last.on.slice(8)) }, last.on), fit[0], today), repeat: fit[0], trial: false, last: null });
  }
  return bills.sort((a, b) => a.name.localeCompare(b.name));
}

export const thisWeek = (spending: Spend[], today: string) => spending.filter((s) => s.on >= weekStart(today) && s.on <= today);
export const hasBill = (p: Private, name: string) => p.dues.some((d) => d.room === "money" && plain(d.name) === plain(name));
export const hasSpend = (p: Private, s: Spend) => p.fun.spent.some((x) => x.on === s.on && x.amount === s.amount && plain(x.what) === plain(s.what));

export const addMoney = (p: Private, bills: NewDue[], spent: Spend[], id: () => string): Private => {
  const next = bills.reduce(saveDue, p);
  return { ...next, fun: { ...next.fun, spent: [...next.fun.spent, ...spent.map((s) => ({ id: id(), ...s }))] } };
};

/* ---------- Calendar spreadsheets, such as classic Outlook's ---------- */

const clock = (s: string) => { const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?/i.exec(s.trim()); return m ? `${String((+m[1] % (m[3] ? 12 : 24)) + (/p/i.test(m[3] ?? "") ? 12 : 0)).padStart(2, "0")}:${m[2]}` : null; };

export function readEventTable(s: Source, pick?: Columns): CalEvent[] {
  const { rows, cols: found, head } = readTable(s.table ?? []);
  const cols = { ...found, ...pick };
  const starts = readDates(rows.map((r) => r[cols.date ?? -1] ?? ""));
  const ends = readDates(rows.map((r) => r[cols.end ?? -1] ?? ""));
  const allDay = head.findIndex((h) => plain(h) === "all day event");
  return rows.flatMap((r, i) => {
    const day = starts[i];
    if (!day) return [];
    const whole = /true|yes/i.test(r[allDay] ?? "");
    let end = ends[i] && ends[i]! > day ? ends[i]! : day;
    // Outlook ends an all-day event at midnight the next day.
    if (whole && end > day) end = addDays(end, -1);
    return [{ id: `${i}`, name: r[cols.name ?? -1] || "Untitled", starts: day, ends: end, time: whole ? null : clock(r[cols.time ?? -1] ?? ""), place: r[cols.place ?? -1] || undefined }];
  });
}
