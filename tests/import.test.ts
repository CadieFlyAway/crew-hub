import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  asTask, findBills, hasSpend, joinPages, kindOf, parseTable, readAmount, readBank, readBills, readDate, readDates, readEventTable, readPages, readTodos, type Source, thisWeek,
} from "../desktop/src/import";
import { EMPTY_PRIVATE } from "../desktop/src/private";

const today = "2026-12-30"; // A Wednesday.
let n = 0;
const id = () => `i${++n}`;
const src = (c: Partial<Source>): Source => ({ name: "file", modified: today, ...c });
const csv = (text: string) => src({ table: parseTable(text) });

describe("Reading dates and money", () => {
  it("reads whole dates", () => {
    for (const s of ["2026-01-05", "2026/1/5", "20260105", "1/5/2026", "01/05/26", "Jan 5, 2026", "January 5th, 2026", "5 January 2026", "Monday, January 5, 2026", "2026-01-05 14:30", "1/5/2026 2:30 PM", "05-Jan-2026"])
      expect(readDate(s), s).toBe("2026-01-05");
  });
  it("moves a time with a zone to the college's day", () => {
    expect(readDate("2026-01-05T04:59:00Z")).toBe("2026-01-04");
    expect(readDate("2026-01-05T05:00:00.000+0000")).toBe("2026-01-05");
  });
  it("never guesses", () => {
    for (const s of ["every Friday", "tomorrow", "Jan 5", "2026-02-30", "13/13/2026", "", "12.50", "May 2026", "1/2"]) expect(readDate(s), s).toBeNull();
  });
  it("reads a whole column day-first if any date needs it", () => {
    expect(readDates(["05/02/2026", "13/02/2026"])).toEqual(["2026-02-05", "2026-02-13"]);
    expect(readDates(["05/02/2026", "06/02/2026"])).toEqual(["2026-05-02", "2026-06-02"]);
    expect(readDates(["46027"])).toEqual(["2026-01-05"]); // Excel
  });
  it("reads amounts with their sign", () => {
    expect(["-$1,234.50", "(12.50)", "12.50-", "$5", "+3.1", ".99", "abc", "", "1/2"].map(readAmount)).toEqual([-123450, -1250, -1250, 500, 310, 99, null, null, null]);
  });
  it("reads quotes, commas and line breaks inside cells", () => {
    expect(parseTable('a,b\r\n"x, ""y""","line\none"\r\n\r\n')).toEqual([["a", "b"], ['x, "y"', "line\none"]]);
    expect(parseTable("a;b\n1,5;2")).toEqual([["a", "b"], ["1,5", "2"]]);
  });
});

describe("Importing to-dos", () => {
  it("reads Todoist, skipping sections and keeping dates it can't read", () => {
    const s = csv("TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE\nsection,Work,,,,,,,,\ntask,Order lanyards,,1,1,,,2027-01-05,en,\ntask,Water plants,,1,1,,,every friday,en,\n,,,,,,,,,");
    expect(kindOf(s)).toBe("tasks");
    expect(readTodos(s)).toEqual({ done: 0, items: [{ text: "Order lanyards", date: "2027-01-05" }, { text: "Water plants (every friday)", date: null }] });
  });
  it("reads TickTick, with title lines on top and finished tasks left out", () => {
    const s = csv('"Date: 2026-12-30+0000"\n"Version: 7.1"\n"Folder Name","List Name","Title","Kind","Due Date","Status","Completed Time"\n"","Home","Fix sink","TEXT","2027-01-02T05:00:00+0000","0",""\n"","Home","Old one","TEXT","","2","2026-01-01T05:00:00+0000"');
    expect(readTodos(s)).toEqual({ done: 1, items: [{ text: "Fix sink", date: "2027-01-02" }] });
  });
  it("reads plain lists and checkboxes", () => {
    const s = src({ text: "- [ ] call mom\n- [x] pay rent\n\n* buy tape\n3. film study" });
    expect(kindOf(s)).toBe("tasks");
    expect(readTodos(s)).toEqual({ done: 1, items: ["call mom", "buy tape", "film study"].map((text) => ({ text, date: null })) });
  });
  it("puts old dates in Someday unless asked", () => {
    const t = { text: "late", date: "2026-05-01" };
    expect([asTask(t, null, today, { sort: false, overdueToday: false }, "a").remindOn, asTask(t, null, today, { sort: false, overdueToday: true }, "a").remindOn]).toEqual([null, today]);
    expect(asTask(t, "work", today, { sort: true, overdueToday: false }, "a").status).toBe("inbox");
    expect(asTask({ text: "x", date: "2027-01-01" }, null, today, { sort: true, overdueToday: false }, "a")).toMatchObject({ status: "todo", remindOn: "2027-01-01" });
  });
});

describe("Importing a journal", () => {
  it("splits one file at its dates", () => {
    const s = src({ text: "Intro words\n\n# January 5, 2026\nGood day. Won 3/1/2026 tickets.\n\n1/6/2026\nLong day.\n" });
    expect(kindOf(s)).toBe("journal");
    expect(readPages(s)).toEqual([{ day: null, text: "Intro words" }, { day: "2026-01-05", text: "Good day. Won 3/1/2026 tickets." }, { day: "2026-01-06", text: "Long day." }]);
  });
  it("uses a date in the file's name", () => expect(readPages(src({ name: "2026-03-04.md", text: "Hi" }))).toEqual([{ day: "2026-03-04", text: "Hi" }]));
  it("keeps two pages from one day", () => expect(joinPages([{ day: "a", text: "1" }, { day: "a", text: "2" }])).toEqual({ a: "1\n\n2" }));
});

describe("Importing bills and bank history", () => {
  const months = (day: string, what: string, amount: string) => ["09", "10", "11", "12"].map((m) => `${m}/${day}/2026,${what} ${m}8812,${amount}`);
  const bank = csv(["Date,Description,Amount", ...months("03", "NETFLIX.COM 866-579-7172 CA", "-15.49"), ...months("15", "WOMBAT ELECTRIC ACH", "-82.10"),
    "09/02/2026,PAYROLL,1500.00", "10/01/2026,TACO SHOP,-9.00", "10/03/2026,TACO SHOP,-11.00", "11/29/2026,TACO SHOP,-8.00",
    "07/04/2026,OLD GYM,-20.00", "08/04/2026,OLD GYM,-20.00", "09/04/2026,OLD GYM,-20.00", "12/28/2026,RECORD STORE,-24.00", "Total,,99"].join("\n"));

  it("finds what repeats, and when it's next due", () => {
    expect(kindOf(bank)).toBe("bank");
    const b = readBank(bank);
    expect([b.spending.length, b.rows, b.skipped]).toEqual([15, 16, 1]);
    expect(findBills(b.spending, today, id).map((x) => [x.name, x.amount, x.due, x.repeat])).toEqual([["Netflix", 1549, "2027-01-03", "month"], ["Wombat Electric", 8210, "2027-01-15", "month"]]);
    expect(thisWeek(b.spending, today)).toEqual([{ on: "2026-12-28", what: "RECORD STORE", amount: 2400 }]);
  });
  it("copes with banks that count spending as positive, or in two columns", () => {
    const card = csv("Transaction Date,Description,Amount\n12/01/2026,A,5.00\n12/02/2026,B,6.00\n12/03/2026,PAYMENT THANK YOU,-11.00");
    expect(readBank(card).spending.map((x) => x.amount)).toEqual([500, 600]);
    expect(readBank(card, true).spending.map((x) => x.amount)).toEqual([1100]);
    const two = csv("Date,Description,Debit,Credit\n12/01/2026,A,5.00,\n12/02/2026,PAY,,900.00");
    expect(readBank(two).spending).toEqual([{ on: "2026-12-01", what: "A", amount: 500 }]);
  });
  it("reads a file with no header", () => {
    const s = csv('"12/01/2026","-12.34","*","","COFFEE PLACE"\n"12/02/2026","-3.00","*","","BAGELS"');
    expect(kindOf(s)).toBe("bank");
    expect(readBank(s).spending[0]).toEqual({ on: "2026-12-01", what: "COFFEE PLACE", amount: 1234 });
  });
  it("reads a list of bills", () => {
    const s = csv("Bill,Amount,Due Date,Frequency\nRent,$900,1/1/2026,Monthly\nDomain,12,3/9/2026,Annually\nMystery,5,the 5th,Monthly");
    expect(kindOf(s)).toBe("bills");
    const { bills, skipped } = readBills(s, today, id);
    expect(bills.map((b) => [b.name, b.amount, b.due, b.repeat])).toEqual([["Rent", 90000, "2027-01-01", "month"], ["Domain", 1200, "2027-03-09", "year"]]);
    expect(skipped).toBe(1);
  });
  it("knows spending it already has", () => {
    const s = { on: today, what: "Record Store", amount: 5 };
    expect(hasSpend({ ...EMPTY_PRIVATE, fun: { weekly: 1, spent: [{ id: "x", ...s, what: "record store" }] } }, s)).toBe(true);
  });
  it("reads a calendar saved as a spreadsheet", () => {
    const s = csv('Subject,Start Date,Start Time,End Date,End Time,All day event,Location\nMeeting,1/5/2027,2:30:00 PM,1/5/2027,3:00:00 PM,False,Gym\nTrip,1/8/2027,12:00:00 AM,1/11/2027,12:00:00 AM,True,');
    expect(kindOf(s)).toBe("calendar");
    expect(readEventTable(s)).toMatchObject([{ name: "Meeting", starts: "2027-01-05", ends: "2027-01-05", time: "14:30", place: "Gym" }, { name: "Trip", starts: "2027-01-08", ends: "2027-01-10", time: null }]);
  });
});

// Needs the desktop app's own packages (npm install in desktop/).
describe.skipIf(!existsSync(new URL("../desktop/node_modules/ical.js", import.meta.url)))("Importing a calendar", async () => {
  const { readCalendar } = await import("../desktop/src/ics");
  const read = (...lines: string[]) => readCalendar(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:x", "X-WR-CALNAME:Work", ...lines, "END:VCALENDAR"].join("\r\n"), "2026-10-31", "2028-02-03");
  const event = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"];
  const brief = (c: ReturnType<typeof read>) => c.events.map((e) => [e.name, e.starts, e.ends, e.time]);

  it("reads times, all-day events and folded lines", () => {
    const c = read(
      ...event("UID:1", "SUMMARY:Staff meeting\\, wee", " kly", "DTSTART:20270106T010000Z", "DTEND:20270106T020000Z", "LOCATION:Gym"),
      ...event("UID:2", "SUMMARY:Break", "DTSTART;VALUE=DATE:20270110", "DTEND;VALUE=DATE:20270113"),
      ...event("UID:3", "SUMMARY:Late game", "DTSTART;TZID=America/Chicago:20270115T200000", "DTEND;TZID=America/Chicago:20270115T230000"),
      ...event("UID:4", "SUMMARY:Off", "STATUS:CANCELLED", "DTSTART:20270106T010000Z"),
      ...event("UID:5", "SUMMARY:Old", "DTSTART:20200106T010000Z"));
    expect(c.name).toBe("Work");
    expect(brief(c)).toEqual([["Staff meeting, weekly", "2027-01-05", "2027-01-05", "20:00"], ["Break", "2027-01-10", "2027-01-12", null], ["Late game", "2027-01-15", "2027-01-15", "21:00"]]);
  });
  it("writes out repeats across daylight saving, with one skipped and one moved", () => {
    const c = read(
      ...event("UID:1", "SUMMARY:Lift", "DTSTART;TZID=America/New_York:20270301T090000", "DTEND;TZID=America/New_York:20270301T100000", "RRULE:FREQ=WEEKLY;COUNT=4", "EXDATE;TZID=America/New_York:20270308T090000"),
      ...event("UID:1", "SUMMARY:Lift (moved)", "RECURRENCE-ID;TZID=America/New_York:20270315T090000", "DTSTART;TZID=America/New_York:20270316T110000", "DTEND;TZID=America/New_York:20270316T120000"));
    expect(brief(c)).toEqual([["Lift", "2027-03-01", "2027-03-01", "09:00"], ["Lift (moved)", "2027-03-16", "2027-03-16", "11:00"], ["Lift", "2027-03-22", "2027-03-22", "09:00"]]);
  });
  it("reaches today from a repeat that began years ago, and stops", () => {
    const c = read(...event("UID:1", "SUMMARY:Standup", "DTSTART:20150105T140000Z", "RRULE:FREQ=DAILY"));
    expect([c.events[0].starts, c.events.at(-1)!.starts, c.cut]).toEqual(["2026-10-31", "2028-02-03", false]);
    expect(read(...event("UID:1", "DTSTART:20261101T140000Z", "RRULE:FREQ=SECONDLY")).cut).toBe(true);
  });
  it("uses Outlook's own zone names, from the details in the file", () => {
    const c = read("BEGIN:VTIMEZONE", "TZID:Pacific Standard Time", "BEGIN:STANDARD", "DTSTART:16010101T020000", "TZOFFSETFROM:-0700", "TZOFFSETTO:-0800", "END:STANDARD", "END:VTIMEZONE",
      ...event("UID:1", "SUMMARY:Call", "DTSTART;TZID=Pacific Standard Time:20270105T090000"));
    expect(brief(c)).toEqual([["Call", "2027-01-05", "2027-01-05", "12:00"]]);
  });
  it("reads reminders, leaving finished ones", () => {
    const c = read("BEGIN:VTODO", "SUMMARY:Order tape", "DUE;VALUE=DATE:20270104", "END:VTODO", "BEGIN:VTODO", "SUMMARY:Done one", "STATUS:COMPLETED", "END:VTODO");
    expect(c.todos).toEqual([{ text: "Order tape", date: "2027-01-04" }]);
  });
  it("refuses something that isn't a calendar", () => expect(() => readCalendar("hello", "2026-01-01", "2027-01-01")).toThrow());
});
