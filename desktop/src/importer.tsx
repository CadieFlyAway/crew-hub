/** "Bring things in": pick, drop or paste, check what was found, then add it. */
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { agoText } from "../../app/lib/desk";
import { addDays, rangeText } from "../../app/lib/hours";
import { ACCEPT, fromText, readFiles } from "./files";
import { readCalendar } from "./ics";
import {
  addMoney, asTask, type Columns, findBills, hasBill, hasSpend, joinPages, type Kind, kindOf, kindsFor, readBank, readBills, readEventTable, readPages, readTable, readTodos, type Source, thisWeek,
} from "./import";
import { TASK_ROOMS, useHouse } from "./parts";
import { adoptJournal, moneyText } from "./private";
import { setCalendar, timeText } from "./state";
import { Behind, useStep } from "./vault";
import { type RoomId, roomName } from "./worlds/worlds";

const things = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const KIND: Record<Kind, string> = { calendar: "A calendar", tasks: "To-dos", journal: "Journal pages", bills: "A list of bills", bank: "Bank history" };
const id = () => crypto.randomUUID();
const label = (s: Source[]) => (s.length === 1 ? s[0].name : `${s.length} files`);

/** Text files are checked together. Everything else is checked one file at a time. */
function groups(sources: Source[]): Source[][] {
  const words = sources.filter((s) => s.text !== undefined || s.pages);
  return [...sources.filter((s) => !words.includes(s)).map((s) => [s]), ...(words.length ? [words] : [])];
}

export function Importer({ files, close }: { files: File[]; close(): void }) {
  const { desk, today, change, go, now, linkNotes, refreshLinks } = useHouse();
  const link = useStep();
  const box = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<Source[][]>([]);
  const [trouble, setTrouble] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<RoomId | null>(null);

  const take = async (picked: File[]) => {
    if (!picked.length) return;
    setBusy(true);
    const r = await readFiles(picked);
    setQueue(groups(r.sources));
    setTrouble(r.trouble);
    setBusy(false);
  };
  useEffect(() => { box.current?.showModal(); void take(files); }, []);

  const follow = (url: string) => link.run(async () => {
    const r = await window.desk.links.try(url);
    if (!r.ok) return r.problem;
    setTrouble([]);
    setQueue([[{ name: "your calendar link", modified: today, ics: r.text, link: r.id }]]);
  });

  const next = (room: RoomId | null) => {
    const to = room ?? last;
    setLast(to);
    setQueue(queue.slice(1));
    if (queue.length > 1) return box.current?.scrollTo(0, 0);
    if (to) { box.current?.close(); go(to); }
  };

  return (
    <dialog ref={box} className="importer" onClose={close} aria-labelledby="import-title">
      <h2 id="import-title">{queue[0] ? `Check ${label(queue[0])}` : "Bring things in"}</h2>
      {trouble.length > 0 && <div className="problem" role="alert">{trouble.slice(0, 5).map((t) => <p key={t}>{t}</p>)}{trouble.length > 5 && <p>And {trouble.length - 5} more like that.</p>}</div>}
      {queue[0] ? (
        <>
          {queue.length > 1 && <p className="m">{things(queue.length - 1, "more file")} after this.</p>}
          <Review key={queue.length} sources={queue[0]} next={next} />
        </>
      ) : (
        <>
          <p>Calendars, to-dos, journals, bills and bank history. You’ll see what’s in it before anything is added.</p>
          <div className="r end"><button className="go" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Reading…" : "Choose files"}</button><small>Or drop files anywhere on the window.</small></div>
          <input ref={input} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void take(f); }} />
          <form className="gap" onSubmit={(e) => {
            e.preventDefault();
            const text = String(new FormData(e.currentTarget).get("text"));
            if (/^\s*(https?|webcals?):\/\/\S+\s*$/i.test(text)) follow(text);
            else if (text.trim()) { setTrouble([]); setQueue([[fromText(text, { name: "what you pasted", modified: today })]]); }
          }}>
            <label>Or paste a list<textarea name="text" rows={3} /></label>
            <div className="r end"><button>Use this</button></div>
          </form>
          <form className="gap" onSubmit={(e) => { e.preventDefault(); follow(String(new FormData(e.currentTarget).get("link"))); }}>
            <label>Or a calendar link, which keeps itself up to date<input name="link" required autoComplete="off" spellCheck={false} placeholder="https://… ending in .ics" /></label>
            {link.trouble}
            <div className="r end"><button disabled={link.busy}>{link.busy ? "Checking…" : "Follow this calendar"}</button></div>
          </form>
          {desk.calendars.length > 0 && (
            <>
              <h3 className="gap">Calendars you’ve added</h3>
              {desk.calendars.map((c) => (
                <div className="li" key={c.name}><span className="tx">{c.name}<small>{things(c.events.length, "event")}, {!c.link ? `added ${rangeText(c.on, c.on)}` : linkNotes[c.link]?.at ? `checked ${agoText(linkNotes[c.link].at!, now.getTime())}` : "updates by itself"}{c.link && linkNotes[c.link]?.problem && <><br />{linkNotes[c.link].problem} Showing the last copy.</>}</small></span><button aria-label={`Remove the calendar: ${c.name}`} onClick={async () => { if ((await change((d) => ({ ...d, calendars: d.calendars.filter((x) => x.name !== c.name) }), "Removed.", !c.link)) && c.link) await window.desk.links.remove(c.link); }}>Remove</button></div>
              ))}
              {desk.calendars.some((c) => c.link) && <div className="r end"><button onClick={() => link.run(refreshLinks)}>{link.busy ? "Checking…" : "Check for new events"}</button></div>}
            </>
          )}
          <details>
            <summary>How do I get a file or link?</summary>
            <ul className="steps">
              <li><b>Google Calendar link:</b> on the website, open Settings, click your calendar’s name on the left, and copy the “Secret address in iCal format.” Work and school accounts sometimes hide it.</li>
              <li><b>Outlook link:</b> on the website, open Settings, then Calendar, then Shared calendars. Publish the calendar and copy its ICS link.</li>
              <li><b>Google Calendar file:</b> on the website, open Settings, then Import &amp; export, then Export. The zip it gives you works as is.</li>
              <li><b>Outlook or Apple Calendar file:</b> look for Save Calendar or Export. You want a file ending in .ics.</li>
              <li><b>Bank:</b> look for Download or Export near your transactions, and pick CSV or Excel. Three months or more finds bills best.</li>
              <li><b>To-do apps:</b> look for Export or Backup in settings. Or copy the list and paste it here.</li>
              <li><b>Journals:</b> text, Markdown, Word, or a Day One JSON export.</li>
            </ul>
          </details>
          <div className="r end"><button onClick={() => box.current?.close()}>Close</button></div>
        </>
      )}
    </dialog>
  );
}

interface Step { sources: Source[]; next(room: RoomId | null): void }

function Review({ sources, next }: Step) {
  const kinds = sources.map(kindsFor).reduce((a, b) => a.filter((k) => b.includes(k)));
  const guesses = sources.map(kindOf);
  const [kind, setKind] = useState<Kind>(kinds.includes(guesses[0]) && guesses.every((g) => g === guesses[0]) ? guesses[0] : kinds.at(-1)!);
  const [cols, setCols] = useState<Columns>({});
  const table = sources[0].table;
  const step = { sources, next, cols };
  const key = `${kind}${JSON.stringify(cols)}`;
  return (
    <>
      {kinds.length > 1 && (
        <div className="r seg gap" role="group" aria-label="What is this?">
          <span className="m">Looks like</span>{kinds.map((k) => <button key={k} aria-pressed={k === kind} onClick={() => { setKind(k); setCols({}); }}>{KIND[k]}</button>)}
        </div>
      )}
      {table && <PickColumns key={kind} table={table} kind={kind} cols={cols} set={setCols} />}
      {kind === "calendar" && <CalendarStep key={key} {...step} />}
      {kind === "tasks" && <TodoStep key={key} {...step} />}
      {kind === "journal" && <JournalStep key={key} {...step} />}
      {kind === "bills" && <Behind>{() => <BillStep key={key} {...step} />}</Behind>}
      {kind === "bank" && <Behind>{() => <BankStep key={key} {...step} />}</Behind>}
      {(kind === "bills" || kind === "bank") && <Locked next={next} />}
    </>
  );
}

/** A way past the lock screen. The steps behind it have their own buttons. */
function Locked({ next }: Pick<Step, "next">) {
  const { vault } = useHouse();
  return vault === "open" ? null : <><p className="m gap">Money goes behind your lock, so that comes first.</p><div className="r end"><button onClick={() => next(null)}>Skip this file</button></div></>;
}

function PickColumns({ table, kind, cols, set }: { table: string[][]; kind: Kind; cols: Columns; set(c: Columns): void }) {
  const found = useMemo(() => readTable(table), [table]);
  const fields = ([["name", "Name"], ["date", "Date"], ["amount", "Amount"]] as const).filter(([f]) => f !== "amount" || kind === "bills" || kind === "bank");
  return (
    <details>
      <summary>Wrong columns? Pick them</summary>
      <div className="pair">
        {fields.map(([f, name]) => (
          <label key={f}>{name}<select value={cols[f] ?? found.cols[f] ?? ""} onChange={(e) => set({ ...cols, [f]: Number(e.target.value) })}>
            <option value="" disabled>None found</option>{found.head.map((h, i) => <option key={i} value={i}>{h}</option>)}
          </select></label>
        ))}
      </div>
    </details>
  );
}

/** Remembers which boxes were changed from how they started. */
function useTicks(start: boolean[]) {
  const [flips, setFlips] = useState<Record<number, boolean>>({});
  const on = (i: number) => flips[i] ?? start[i];
  return { on, set: (i: number, v: boolean) => setFlips((f) => ({ ...f, [i]: v })), all: (v: boolean) => setFlips(Object.fromEntries(start.map((_, i) => [i, v]))), count: start.filter((_, i) => on(i)).length };
}
type Ticks = ReturnType<typeof useTicks>;

const Row = ({ ticks, i, children, note, off }: { ticks: Ticks; i: number; children: ReactNode; note?: ReactNode; off?: boolean }) => (
  <label className="pick"><input type="checkbox" checked={ticks.on(i)} disabled={off} onChange={(e) => ticks.set(i, e.target.checked)} /><span className="tx">{children}{note && <small>{note}</small>}</span></label>
);

const Buttons = ({ add, off, next }: { add: string; off?: boolean; next: Step["next"] }) => (
  <div className="r end foot-row"><button className="go" disabled={off}>{add}</button><button type="button" onClick={() => next(null)}>Skip this</button></div>
);

/** Holds the button down while saving, so a double press can't add everything twice. */
function useAdd(next: Step["next"]) {
  const [busy, setBusy] = useState(false);
  const add = (save: () => Promise<boolean>, room: RoomId) => async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    if (await save()) next(room);
    else setBusy(false);
  };
  return { busy, add };
}

type Props = Step & { cols: Columns };

function CalendarStep({ sources: [s], next, cols }: Props) {
  const { desk, today, change } = useHouse();
  const { busy, add } = useAdd(next);
  const until = addDays(today, 400);
  const read = useMemo(() => {
    try {
      return s.ics !== undefined ? readCalendar(s.ics, addDays(today, -60), until) : { name: null, events: readEventTable(s, cols), bad: 0, cut: false };
    } catch {
      return null;
    }
  }, [s]);
  const [name, setName] = useState(read?.name || s.name.replace(/\.\w+$/, ""));
  if (!read) return <form><p className="problem" role="alert">That calendar couldn’t be read. It may be damaged. Try exporting it again.</p><Buttons add="Add" off next={next} /></form>;
  const old = desk.calendars.find((c) => c.name === name.trim());
  const coming = read.events.filter((e) => e.ends >= today);
  return (
    <form onSubmit={add(async () => {
      if (s.link && !(await window.desk.links.keep(s.link))) return false;
      const ok = await change((d) => setCalendar(d, { name: name.trim(), on: today, until, events: read.events, ...(s.link && { link: s.link }) }), `Added ${things(read.events.length, "event")}.`, !s.link && !old?.link);
      if (ok && old?.link && old.link !== s.link) await window.desk.links.remove(old.link);
      return ok;
    }, "month")}>
      <p className="gap"><b>{things(read.events.length, "event")}</b>, {things(coming.length, "one", "of them")} still to come.</p>
      {coming.slice(0, 5).map((e) => <div className="li" key={e.id}><span className="tx">{e.name}</span><span className="m">{rangeText(e.starts, e.ends)}{e.time && `, ${timeText(e.time)}`}</span></div>)}
      {coming.length > 5 && <p className="m">And {things(coming.length - 5, "more", "more")}.</p>}
      <label className="gap">Call it<input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
      {old && <p className="gap">This replaces the {old.name} you added {rangeText(old.on, old.on)}.</p>}
      {read.bad > 0 && <p className="gap">{things(read.bad, "event")} couldn’t be read and won’t be added.</p>}
      {read.cut && <p className="gap">That’s a lot of events, so only the first 5,000 are here.</p>}
      <p className="m gap">{s.ics !== undefined && `Covers through ${rangeText(until, until)}, ${until.slice(0, 4)}. `}{s.link ? "New events show up by themselves. The app checks every half hour while it’s running, but Google and Outlook can take a few hours to pass changes along." : "It’s a copy, so new events won’t show up by themselves. Bring in the same calendar again to update it, or use a calendar link."} Calendars aren’t behind the lock.</p>
      <Buttons add={old ? "Replace it" : "Add calendar"} off={busy || !read.events.length} next={next} />
    </form>
  );
}

function TodoStep({ sources, next, cols }: Props) {
  const { desk, today, change } = useHouse();
  const { busy, add } = useAdd(next);
  const { items, done } = useMemo(() => {
    const all = sources.map((s) => {
      try {
        return s.ics !== undefined ? { items: readCalendar(s.ics, today, today).todos, done: 0 } : readTodos(s, cols);
      } catch {
        return { items: [], done: 0 };
      }
    });
    return { items: all.flatMap((x) => x.items), done: all.reduce((n, x) => n + x.done, 0) };
  }, [sources]);
  const plain = (t: string) => t.trim().toLowerCase();
  const here = useMemo(() => new Set(desk.notes.filter((n) => !n.doneOn).map((n) => plain(n.text))), []);
  const known = items.map((t, i) => here.has(plain(t.text)) || items.findIndex((x) => plain(x.text) === plain(t.text) && x.date === t.date) < i);
  const long = items.map((t) => t.text.length > 500);
  const ticks = useTicks(items.map((_, i) => !known[i] && !long[i]));
  const [room, setRoom] = useState("");
  const [sort, setSort] = useState(false);
  const [overdueToday, setOverdue] = useState(false);
  const late = items.filter((t, i) => ticks.on(i) && t.date && t.date < today).length;
  return (
    <form onSubmit={add(() => {
      const tasks = items.filter((_, i) => ticks.on(i)).map((t) => asTask(t, (room || null) as RoomId | null, today, { sort, overdueToday }, id()));
      return change((d) => ({ ...d, notes: [...d.notes, ...tasks] }), `Added ${things(tasks.length, "to-do")}.`, true);
    }, sort || !items.some((t) => t.date && t.date >= today) ? "ideas" : "week")}>
      <p className="gap"><b>{things(items.length, "to-do")}</b>{done > 0 && `, plus ${done} already finished that ${done === 1 ? "stays" : "stay"} behind`}.</p>
      {items.length > 0 && (
        <>
          <div className="pair">
            <label>Room<select value={room} onChange={(e) => setRoom(e.target.value)}><option value="">No room</option>{TASK_ROOMS.map((r) => <option key={r} value={r}>{roomName(desk.look.world, r)}</option>)}</select></label>
            <label>With no date<select value={sort ? "sort" : "someday"} onChange={(e) => setSort(e.target.value === "sort")}><option value="someday">Save for someday</option><option value="sort">Let me sort them one at a time</option></select></label>
            {late > 0 && <label>{things(late, "is", "are")} past due<select value={overdueToday ? "today" : "someday"} onChange={(e) => setOverdue(e.target.value === "today")}><option value="someday">Treat as no date</option><option value="today">Put on today</option></select></label>}
          </div>
          <Everything ticks={ticks} total={items.length} />
          <div className="picks">{items.map((t, i) => <Row key={i} ticks={ticks} i={i} off={long[i]} note={long[i] ? "Too long for a to-do. Try it as a journal page." : [t.date && `${rangeText(t.date, t.date)}, ${t.date.slice(0, 4)}`, known[i] && "Already here"].filter(Boolean).join(" · ")}>{t.text.slice(0, 500)}</Row>)}</div>
        </>
      )}
      <Buttons add={`Add ${things(ticks.count, "to-do")}`} off={busy || !ticks.count} next={next} />
    </form>
  );
}

const Everything = ({ ticks, total }: { ticks: Ticks; total: number }) => total > 3 && <div className="r end"><button type="button" onClick={() => ticks.all(true)}>Tick all</button><button type="button" onClick={() => ticks.all(false)}>Untick all</button></div>;

function JournalStep({ sources, next }: Props) {
  const { today, change, changePrivate, vault } = useHouse();
  const { busy, add } = useAdd(next);
  const pages = useMemo(() => sources.flatMap((s) => readPages(s).map((p) => ({ ...p, modified: s.modified }))), [sources]);
  const [days, setDays] = useState(() => pages.map((p) => p.day ?? (p.modified > today ? today : p.modified)));
  const ticks = useTicks(pages.map(() => true));
  if (vault === "locked" || vault === "damaged") return <><Behind>{() => null}</Behind><div className="r end"><button onClick={() => next(null)}>Skip this</button></div></>;
  const guessed = pages.filter((p) => !p.day).length;
  return (
    <form onSubmit={add(() => {
      const joined = joinPages(pages.flatMap((p, i) => (ticks.on(i) ? [{ day: days[i], text: p.text }] : [])));
      const say = `Added ${things(Object.keys(joined).length, "journal day")}.`;
      return vault === "open" ? changePrivate((p) => adoptJournal(p, joined), say) : change((d) => ({ ...d, journal: adoptJournal({ journal: d.journal }, joined).journal }), say);
    }, "ideas")}>
      <p className="gap"><b>{things(pages.length, "page")}</b>. {vault === "open" ? "They’ll go behind your lock." : "They won’t be encrypted until you set up the lock in the money or health room. They’ll move behind it when you do."}</p>
      {guessed > 0 && <p className="gap">{guessed === pages.length ? "No dates found, so these use" : `${things(guessed, "page has", "pages have")} no date, so ${guessed === 1 ? "it uses" : "they use"}`} the day the file last changed. Fix any that are wrong.</p>}
      <div className="picks">
        {pages.map((p, i) => (
          <div className="page-row" key={i}>
            <Row ticks={ticks} i={i}>{p.text.slice(0, 140)}{p.text.length > 140 && "…"}</Row>
            <input type="date" aria-label={`Day for: ${p.text.slice(0, 40)}`} required={ticks.on(i)} max={ticks.on(i) ? today : undefined} value={days[i]} onChange={(e) => setDays(days.map((d, j) => (j === i ? e.target.value : d)))} />
          </div>
        ))}
      </div>
      <p className="m gap">Days that already have a page keep it. The new words go above it.</p>
      <Buttons add={`Add ${things(ticks.count, "page")}`} off={busy || !ticks.count} next={next} />
    </form>
  );
}

const OFTEN = { once: "once", day: "every day", week: "every week", month: "every month", year: "every year" };

function BillStep({ sources: [s], next, cols }: Props) {
  const { priv, today, changePrivate } = useHouse();
  const { busy, add } = useAdd(next);
  const { bills, skipped } = useMemo(() => readBills(s, today, id, cols), [s]);
  const [known] = useState(() => bills.map((b) => hasBill(priv!, b.name)));
  const ticks = useTicks(known.map((k) => !k));
  return (
    <form onSubmit={add(() => changePrivate((p) => addMoney(p, bills.filter((_, i) => ticks.on(i)), [], id), `Added ${things(ticks.count, "bill")}.`, true), "money")}>
      <p className="gap"><b>{things(bills.length, "bill")}</b>.{skipped > 0 && ` ${things(skipped, "row")} without a name or a full date ${skipped === 1 ? "was" : "were"} left out.`}</p>
      <div className="picks">{bills.map((b, i) => <Row key={b.id} ticks={ticks} i={i} note={[b.amount !== null && moneyText(b.amount), `Next ${rangeText(b.due, b.due)}`, OFTEN[b.repeat], known[i] && "Already here"].filter(Boolean).join(" · ")}>{b.name}</Row>)}</div>
      <Buttons add={`Add ${things(ticks.count, "bill")}`} off={busy || !ticks.count} next={next} />
    </form>
  );
}

function BankStep(p: Props) {
  const [swap, setSwap] = useState(false);
  return <BankFound key={String(swap)} {...p} swap={swap} setSwap={setSwap} />;
}

function BankFound({ sources: [s], next, cols, swap, setSwap }: Props & { swap: boolean; setSwap(s: boolean): void }) {
  const { priv, today, changePrivate } = useHouse();
  const { busy, add } = useAdd(next);
  const { bank, bills, week } = useMemo(() => {
    const bank = readBank(s, swap, cols);
    return { bank, bills: findBills(bank.spending, today, id), week: thisWeek(bank.spending, today) };
  }, [s]);
  const [known] = useState(() => ({ bills: bills.map((b) => hasBill(priv!, b.name)), week: week.map((w) => hasSpend(priv!, w)) }));
  const a = useTicks(known.bills.map((k) => !k));
  const b = useTicks(week.map(() => false));
  const total = a.count + b.count;
  return (
    <form onSubmit={add(() => changePrivate((p) => addMoney(p, bills.filter((_, i) => a.on(i)), week.filter((_, i) => b.on(i)), id), `Added ${things(total, "thing")}.`, true), "money")}>
      <p className="gap">Read {things(bank.rows, "transaction")}, {bank.spending.length.toLocaleString("en-US")} of them spending.{bank.skipped > 0 && ` ${things(bank.skipped, "row")} without a date and amount ${bank.skipped === 1 ? "was" : "were"} left out.`} Only what you tick is kept. The rest is forgotten.</p>
      <h3 className="gap">These look like bills</h3>
      {bills.length ? <div className="picks">{bills.map((x, i) => <Row key={x.id} ticks={a} i={i} note={[moneyText(x.amount!), `Next around ${rangeText(x.due, x.due)}`, OFTEN[x.repeat], known.bills[i] && "Already here"].filter(Boolean).join(" · ")}>{x.name}</Row>)}</div> : <p className="m">Nothing repeats here yet. A file with three months or more works best.</p>}
      {week.length > 0 && (
        <>
          <h3 className="gap">Spent this week</h3>
          <p className="m">Tick anything that came out of fun money.</p>
          <div className="picks">{week.map((x, i) => <Row key={i} ticks={b} i={i} note={[moneyText(x.amount), rangeText(x.on, x.on), known.week[i] && "Already counted"].filter(Boolean).join(" · ")}>{x.what || "No description"}</Row>)}</div>
        </>
      )}
      <label className="check"><input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} />This is backwards: it’s showing money coming in</label>
      <Buttons add={total ? `Add ${things(total, "thing")}` : "Add"} off={busy || !total} next={next} />
    </form>
  );
}
