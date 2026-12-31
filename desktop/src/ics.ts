/** Reads calendar files. Repeating events are written out one by one. */
import ICAL from "ical.js";
import { addDays } from "../../app/lib/hours";
import { localDate, type Todo, ZONE } from "./import";
import type { CalEvent } from "./state";

/** A repeating event that runs away stops here. */
const MAX_STEPS = 20_000;
export const MAX_EVENTS = 5000;

export interface Calendar { name: string | null; events: CalEvent[]; todos: Todo[]; bad: number; cut: boolean }

const parts = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

/** Milliseconds `zone` is ahead of UTC at that moment. */
const ahead = (zone: string, at: number) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(at).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at;
};

function moment(t: ICAL.Time, tzid: string | undefined): Date {
  if (t.zone !== ICAL.Timezone.localTimezone) return new Date(t.toUnixTime() * 1000);
  // No zone details in the file: use the named zone if it's a standard one, else take the clock time as written.
  let zone = ZONE;
  try {
    if (tzid) zone = new Intl.DateTimeFormat("en", { timeZone: tzid }).resolvedOptions().timeZone;
  } catch { /* Not a standard name. */ }
  const wall = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);
  return new Date(wall - ahead(zone, wall - ahead(zone, wall)));
}

/** Everything from `from` through `until`. Throws if it isn't a calendar file. */
export function readCalendar(text: string, from: string, until: string): Calendar {
  const parsed = ICAL.parse(text) as unknown[];
  const cals = (Array.isArray(parsed[0]) ? parsed : [parsed]).map((j) => new ICAL.Component(j as never)).filter((c) => c.name === "vcalendar");
  if (!cals.length) throw new Error("not a calendar");
  const out: Calendar = { name: null, events: [], todos: [], bad: 0, cut: false };
  for (const cal of cals) {
    out.name ??= (cal.getFirstPropertyValue("x-wr-calname") as string | null)?.trim() || null;
    for (const z of cal.getAllSubcomponents("vtimezone")) {
      const zone = new ICAL.Timezone(z);
      if (!ICAL.TimezoneService.has(zone.tzid)) ICAL.TimezoneService.register(zone, zone.tzid);
    }
    for (const t of cal.getAllSubcomponents("vtodo")) {
      const text = String(t.getFirstPropertyValue("summary") ?? "").trim();
      if (!text || t.getFirstPropertyValue("completed") || /^(COMPLETED|CANCELLED)$/i.test(String(t.getFirstPropertyValue("status") ?? ""))) continue;
      const due = t.getFirstPropertyValue("due") as ICAL.Time | null;
      out.todos.push({ text, date: !due ? null : due.isDate ? due.toString().slice(0, 10) : localDate(moment(due, t.getFirstProperty("due")?.getFirstParameter("tzid"))) });
    }
    const byId = new Map<string, { main?: ICAL.Component; changed: ICAL.Component[] }>();
    cal.getAllSubcomponents("vevent").forEach((e, i) => {
      const uid = String(e.getFirstPropertyValue("uid") ?? `none-${i}`);
      const g = byId.get(uid) ?? { changed: [] };
      if (e.getFirstPropertyValue("recurrence-id")) g.changed.push(e);
      else g.main = e;
      byId.set(uid, g);
    });
    const add = (e: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null) => {
      if (/^CANCELLED$/i.test(String(e.component.getFirstPropertyValue("status") ?? ""))) return;
      const tz = e.component.getFirstProperty("dtstart")?.getFirstParameter("tzid");
      let starts: string, ends: string, time: string | null = null;
      if (start.isDate) {
        starts = start.toString().slice(0, 10);
        ends = end ? addDays(end.toString().slice(0, 10), -1) : starts; // The end of an all-day event is the day after.
      } else {
        const at = moment(start, tz);
        starts = localDate(at);
        time = parts(at);
        // Ending at midnight is still the day before.
        ends = end ? localDate(new Date(Math.max(at.getTime(), moment(end, tz).getTime() - 1000))) : starts;
      }
      if (ends < starts) ends = starts;
      if (ends < from || starts > until) return;
      if (out.events.length >= MAX_EVENTS) return void (out.cut = true);
      out.events.push({ id: `${out.events.length}`, name: e.summary?.trim() || "Untitled", starts, ends, time, place: e.location?.trim() || undefined });
    };
    for (const { main, changed } of byId.values()) {
      try {
        if (!main) {
          for (const c of changed) { const e = new ICAL.Event(c); add(e, e.startDate, e.endDate); }
          continue;
        }
        const e = new ICAL.Event(main, { exceptions: changed });
        if (!e.startDate) throw new Error("no start");
        if (!e.isRecurring()) { add(e, e.startDate, e.endDate); continue; }
        const each = e.iterator();
        for (let n = 0, next = each.next(); next && n < MAX_STEPS; n++, next = each.next()) {
          if (next.toString().slice(0, 10) > addDays(until, 1)) break;
          if (next.toString().slice(0, 10) < addDays(from, -60)) continue;
          const o = e.getOccurrenceDetails(next);
          add(o.item, o.startDate, o.endDate);
        }
      } catch {
        out.bad++;
      }
    }
  }
  out.events.sort((a, b) => a.starts.localeCompare(b.starts) || (a.time ?? "").localeCompare(b.time ?? ""));
  return out;
}
