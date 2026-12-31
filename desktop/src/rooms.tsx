/** The rooms. Each one reads the same tasks, so nothing has to be written down twice. */
import { type FormEvent, useEffect, useRef, useState } from "react";
import { agoText, type DeskItem, splitDump } from "../../app/lib/desk";
import { addDays, rangeText } from "../../app/lib/hours";
import { Card, Helper, Line, PARTS, RoomTasks, Sort, TaskList, useHouse } from "./parts";
import {
  addNotes, bookmark, dayOf, eventsOn, timeText, drawTarot, type Energy, energyOn, fits, type Goal, minutesOf, minutesText,
  monthDays, moonPhase, moveMonth, notToday, open, putAway, start, type Task,
} from "./state";
import { Drawing } from "./look";
import { byDue, type Private, settle } from "./private";
import { rebase } from "./sync";
import { Behind, Health, Money, Unlock } from "./vault";
import { drawCard, MAJOR } from "./worlds/tarot";
import { DECREES, venatSitting } from "./worlds/venat";
import { type RoomId, roomName, WORLDS } from "./worlds/worlds";

const ENERGY: [Energy, string][] = [["any", "Anything"], ["five", "I have 5 minutes"], ["low", "Low battery"], ["deep", "Locked in"]];
const weekday = (d: string, style: "short" | "long" = "long") => new Intl.DateTimeFormat("en-US", { weekday: style, timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
export const fullDate = (d: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

let decree = 0;
export const useVenat = () => {
  const { say } = useHouse();
  return () => say(DECREES[decree++ % DECREES.length]);
};

const steps = (title: string, min: number) => [
  `Open or grab what you need for “${title}.” That’s the whole step.`,
  `Set a timer for ${Math.min(min, 10)} minutes.`,
  "Do the easiest part first. Stop when the timer goes, if you want. It still counts.",
];

function Home({ dumpAt }: { dumpAt: number }) {
  const { desk, items, today, now, low, shortcut, change, say, finish, finishPrivate, vault } = useHouse();
  const [asking, setAsking] = useState(false);
  const [help, setHelp] = useState<string | null>(null);
  const venat = useVenat();
  const dump = useRef<HTMLTextAreaElement>(null);
  useEffect(() => void (dumpAt && dump.current?.focus()), [dumpAt]);

  const level = energyOn(desk, today);
  const able = items.filter((i) => fits(level, minutesOf(desk, i)));
  const current = desk.focus ? able.find((i) => i.key === desk.focus!.key) : undefined;
  const top = current ?? able[0];
  const others = items.length - (top ? 1 : 0);
  const w = WORLDS[desk.look.world];
  const soon = open(desk).filter((t) => t.status === "todo" && t.remindOn && t.remindOn > today && t.remindOn <= addDays(today, 3)).sort((a, b) => a.remindOn!.localeCompare(b.remindOn!));

  useEffect(() => { if (vault !== "locked") setAsking(false); }, [vault]);

  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const nextEvent = eventsOn(desk, today).find((e) => e.time && e.time > clock);

  const why = (i: DeskItem) => {
    if (i.key.startsWith("private")) return `Next up. ${i.why}.`;
    const t = desk.notes.find((n) => `note:${n.id}` === i.key);
    return t?.room ? `Next up, from ${roomName(desk.look.world, t.room)}` : i.key.startsWith("note:") ? "Next up" : `Next up, from ${roomName(desk.look.world, "work")}. ${i.why}.`;
  };

  return (
    <>
      <section className="card now">
        <button className="sit" aria-label="HRH Venat Xandrii Pierce" onClick={venat}><Drawing svg={venatSitting(low)} /></button>
        <div className="r seg" role="group" aria-label="How much have you got in you?">
          {ENERGY.map(([v, l]) => <button key={v} aria-pressed={level === v} onClick={() => change((d) => ({ ...d, energy: { level: v, on: today } }))}>{l}</button>)}
        </div>
        {top ? (
          <>
            <p className="m gap">{current ? `Where was I? You left off ${agoText(desk.focus!.at, now.getTime())}.` : why(top)}</p>
            <p className="ttl">{top.title}</p>
            <p className="m">About {minutesText(minutesOf(desk, top))}</p>
            {current && (
              <form className="place" key={top.key} onSubmit={(e) => {
                e.preventDefault();
                const note = String(new FormData(e.currentTarget).get("note")).trim();
                change((d) => bookmark(d, note, Date.now()), "Saved. It’ll be here when you get back.");
              }}>
                <label>Got pulled away? Leave yourself the next step<input name="note" maxLength={300} defaultValue={desk.focus!.note} placeholder="Waiting on a price, then email Maya" /></label>
                <button>Save my place</button>
              </form>
            )}
            <div className="r">
              {top.key === "private" && !asking && <button className="go" onClick={() => setAsking(true)}>Unlock</button>}
              {!current && !top.key.startsWith("private") && <button className="go" onClick={() => change((d) => start(d, top.key, Date.now()), "Started.")}>Start this</button>}
              {top.clear && <button className={current || top.key.startsWith("private") ? "go" : ""} onClick={(e) => (top.key.startsWith("private:") ? finishPrivate((p) => settle(p, top.key.slice(8), today), e.currentTarget) : finish((d) => putAway(d, top, top.clear!.until, today), e.currentTarget))}>{top.clear.label}</button>}
              {top.link && <button onClick={() => window.desk.open(top.link!.to)}>{top.link.label} in Crew Hub</button>}
              <button onClick={() => change((d) => notToday(d, top, today), "Tomorrow, then.", true)}>Not today</button>
              {current && <button onClick={() => change((d) => ({ ...d, focus: null }), "Put down.")}>Put it down</button>}
              {top.key !== "private" && <button aria-expanded={help === top.key} onClick={() => setHelp(help === top.key ? null : top.key)}>Break it down with {w.helper}</button>}
            </div>
            {asking && top.key === "private" && <Unlock />}
            {help === top.key && <ol className="steps">{steps(top.title, minutesOf(desk, top)).map((s) => <li key={s}>{s}</li>)}</ol>}
          </>
        ) : (
          <>
            <p className="ttl">{items.length ? "Nothing that fits right now" : "Nothing needs you right now"}</p>
            <p className="m">{items.length ? "That counts as done for now. Go rest, or try a different energy level." : "Anything you’ve put off will come back on its own."}</p>
          </>
        )}
        {nextEvent && <p className="m gap">Next on your calendar: <b>{nextEvent.name}</b>, {timeText(nextEvent.time!)}.</p>}
        {low && others > 0 && <p className="m gap">{others === 1 ? "One other thing is" : `${others} other things are`} safe and can wait. When you’ve got more in you, tap Anything.</p>}
      </section>

      {(!low || dumpAt > 0) && (
        <div className="g">
          <Card title="Brain dump">
            <form onSubmit={async (e) => {
              e.preventDefault();
              const r = splitDump(dump.current!.value);
              if (!r.ok) return say(r.reason);
              const text = r.lines.length === 1 ? "Got it. It’s out of your head." : `Got all ${r.lines.length}. They’re out of your head.`;
              if (await change((d) => addNotes(d, r.lines, () => crypto.randomUUID()), text)) dump.current!.value = "";
            }}>
              <label>One thing per line. Sort it later.
                <textarea ref={dump} rows={3} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.form!.requestSubmit(); }} />
              </label>
              <div className="r end"><button className="go">Get it out of my head</button><small>{desk.notes.filter((n) => n.status === "inbox").length} waiting in {roomName(desk.look.world, "ideas")}</small></div>
              {shortcut && <small>{shortcut} brings you here from any app.</small>}
            </form>
          </Card>
          {!low && <Card title="Coming up"><TaskList tasks={soon} day room none="The next three days are clear." add={{ remindOn: addDays(today, 1) }} /></Card>}
        </div>
      )}
    </>
  );
}

const onDay = (tasks: Task[], day: string, today: string) => tasks.filter((t) => dayOf(t, today) === day);

function CrewItems({ title }: { title: string }) {
  const { items, today, change, finish } = useHouse();
  const crew = items.filter((i) => !/^(note:|private)/.test(i.key));
  if (!crew.length) return null;
  return (
    <Card title={title}>
      {crew.map((i) => (
        <div className="li" key={i.key}>
          <span className="tx">{i.title}<small>{i.why}</small></span>
          <span className="r">
            {i.link && <button aria-label={`${i.link.label} in Crew Hub`} onClick={() => window.desk.open(i.link!.to)}>Open</button>}
            {i.clear && <button aria-label={`${i.clear.label}: ${i.title}`} onClick={(e) => finish((d) => putAway(d, i, i.clear!.until, today), e.currentTarget)}>{i.clear.label}</button>}
            <button aria-label={`Not today: ${i.title}`} onClick={() => change((d) => notToday(d, i, today), "Tomorrow, then.", true)}>Not today</button>
          </span>
        </div>
      ))}
    </Card>
  );
}

/** Bills and care on one day, while they're unlocked. Overdue ones count as today. */
const usePrivateOn = () => {
  const { priv, today } = useHouse();
  return (day: string) => (priv?.dues ?? []).filter((d) => (d.due < today ? today : d.due) === day).sort(byDue);
};
const PrivateLines = ({ day }: { day: string }) => {
  const { desk } = useHouse();
  return usePrivateOn()(day).map((d) => <Line key={d.id} note={roomName(desk.look.world, d.room)}>{d.trial ? `Cancel ${d.name}` : d.name}</Line>);
};

function Today() {
  const { desk, today } = useHouse();
  const mine = onDay(desk.notes, today, today);
  const dues = usePrivateOn()(today).length > 0;
  const events = useEvents();
  const done = mine.filter((t) => t.doneOn).length;
  return (
    <>
      <Card>
        <p><b>{done} of {mine.length} done.</b> <span className="m">Anything left over moves to tomorrow by itself.</span></p>
        <div className="meter"><i style={{ width: `${mine.length ? (done / mine.length) * 100 : 0}%` }} /></div>
      </Card>
      {events(today).length > 0 && <Card title="On the calendar"><EventLines day={today} /></Card>}
      <div className="g">
        <Card title="Any time"><TaskList tasks={mine.filter((t) => !t.part)} add={{ remindOn: today }} room /></Card>
        {PARTS.map(([p, name]) => <Card key={p} title={name}><TaskList tasks={mine.filter((t) => t.part === p)} add={{ remindOn: today, part: p }} room none="" /></Card>)}
      </div>
      {dues && <Card title="Private, due today"><PrivateLines day={today} /></Card>}
      <CrewItems title="Waiting in Crew Hub" />
    </>
  );
}

/** Crew Hub's dates and imported calendars. */
const useEvents = () => {
  const { crew, desk } = useHouse();
  return (day: string) => [
    ...(crew?.events ?? []).filter((e) => e.starts <= day && e.ends >= day).map((e) => ({ id: e.id, name: e.name, time: null as string | null, place: undefined as string | undefined, note: rangeText(e.starts, e.ends) })),
    ...eventsOn(desk, day).map((e) => ({ id: e.id, name: e.name, time: e.time, place: e.place, note: e.time ? timeText(e.time) : e.starts === e.ends ? "All day" : rangeText(e.starts, e.ends) })),
  ];
};
const EventLines = ({ day }: { day: string }) => useEvents()(day).map((e) => <Line key={e.id} note={e.note}>{e.name}{e.place && <small>{e.place}</small>}</Line>);

function Week() {
  const { desk, today } = useHouse();
  const events = useEvents();
  return (
    <div className="week">
      {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => (
        <section key={d} className={`card${d === today ? " on" : ""}`}>
          <h3>{d === today ? "Today" : `${weekday(d)} ${Number(d.slice(8))}`}</h3>
          {events(d).map((e) => <p className="m" key={e.id}>{e.time && `${timeText(e.time)} `}{e.name}</p>)}
          <PrivateLines day={d} />
          <TaskList tasks={onDay(desk.notes, d, today)} none={events(d).length ? "" : "Open"} add={{ remindOn: d }} room />
        </section>
      ))}
    </div>
  );
}

function Moon({ date }: { date: string }) {
  const p = moonPhase(date);
  const waxing = p < 0.5;
  const k = Math.cos(p * 2 * Math.PI);
  return (
    <svg className="moon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="#04111d" />
      <path d={`M8 1A7 7 0 0 ${waxing ? 1 : 0} 8 15A${Math.max(0.01, Math.abs(k) * 7)} 7 0 0 ${k > 0 === waxing ? 0 : 1} 8 1z`} fill="#f4f7b8" />
    </svg>
  );
}

function Month() {
  const { desk, today } = useHouse();
  const events = useEvents();
  const privately = usePrivateOn();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState(today);
  const to = (m: string) => { setMonth(m); setDay(m === today.slice(0, 7) ? today : `${m}-01`); };
  const moons = desk.look.world === "astra" || desk.look.world === "dark";
  return (
    <>
      <Card>
        <div className="r turn">
          <button onClick={() => to(moveMonth(month, -1))}>Back</button>
          <h2 className="flat" aria-live="polite">{new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`))}</h2>
          <button onClick={() => to(moveMonth(month, 1))}>Next</button>
        </div>
        <div className="mon">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => <small key={w}>{w}</small>)}
          {monthDays(month).map((d, i) => {
            if (!d) return <span key={i} />;
            const tasks = onDay(desk.notes, d, today).filter((t) => !t.doneOn);
            const n = tasks.length + events(d).length + privately(d).length;
            return (
              <button key={d} className={d === today ? "now-day" : ""} aria-pressed={day === d} aria-label={`${fullDate(d)}, ${n} ${n === 1 ? "thing" : "things"}`} onClick={() => setDay(d)}>
                {Number(d.slice(8))}{moons && <Moon date={d} />}
                <span className="dots">{events(d).slice(0, 2).map((e) => <i key={e.id} className="event" />)}{[...tasks, ...privately(d)].slice(0, 4).map((t) => <i key={t.id} />)}</span>
              </button>
            );
          })}
        </div>
      </Card>
      <Card title={day === today ? "Today" : fullDate(day)}>
        <EventLines day={day} />
        <PrivateLines day={day} />
        <TaskList tasks={onDay(desk.notes, day, today)} room add={{ remindOn: day }} />
      </Card>
    </>
  );
}

function HubCard() {
  const { hub, setHub, now } = useHouse();
  const [url, setUrl] = useState(hub.url ?? "");
  return (
    <Card title="Crew Hub connection">
      {hub.problem && <p className="problem" role="alert">{hub.problem}</p>}
      {hub.state === "on" && (
        <>
          <p className="m">Connected as {hub.crew?.name}. Updated {hub.at ? agoText(hub.at, now.getTime()) : "never"}.</p>
          <div className="r end">
            <button onClick={() => window.desk.open("/")}>Open Crew Hub</button>
            <button onClick={async () => setHub(await window.desk.refresh())}>Check now</button>
            <button onClick={async () => setHub(await window.desk.disconnect())}>Disconnect</button>
          </div>
        </>
      )}
      {hub.state === "waiting" && (
        <>
          <p>Crew Hub opened in your browser. Approve this computer there if it shows this code:</p>
          <p className="n code">{hub.code}</p>
          <p className="m">Had to sign in first? Sign in, come back here, and press Open it again.</p>
          <div className="r end">
            <button className="go" onClick={async () => setHub(await window.desk.connect(hub.url!))}>Open it again</button>
            <button onClick={async () => setHub(await window.desk.disconnect())}>Cancel</button>
          </div>
        </>
      )}
      {hub.state === "off" && (
        <form onSubmit={async (e) => { e.preventDefault(); setHub(await window.desk.connect(url)); }}>
          <p className="m">Connect to see hours to approve, crew who are behind, open Lead spots and dates. The Athenaeum only reads Crew Hub. What you write here never goes to Crew Hub.</p>
          <label className="gap">Crew Hub’s web address<input value={url} onChange={(e) => setUrl(e.target.value)} required placeholder="http://localhost:5173 for the demo" /></label>
          <div className="r end"><button className="go">Connect</button></div>
        </form>
      )}
    </Card>
  );
}

function Work() {
  const { crew, today } = useHouse();
  const dates = (crew?.events ?? []).filter((e) => e.ends >= today).sort((a, b) => a.starts.localeCompare(b.starts)).slice(0, 5);
  return (
    <>
      {crew && (
        <div className="g">
          <Card title="From Crew Hub">
            <div className="r"><span className="n">{crew.toApprove}</span><span>hour {crew.toApprove === 1 ? "entry" : "entries"} waiting for you</span></div>
            {crew.behind.map((p) => <Line key={p.id} note={`${p.short} hours behind`}>{p.name}</Line>)}
            {crew.noLead.map((u) => <Line key={u.id} note="Open spot">{u.name} has no Lead</Line>)}
            {!crew.behind.length && !crew.noLead.length && <p className="m">Everyone is on pace, and every unit has a Lead.</p>}
          </Card>
          <Card title="Dates to watch">{dates.length ? dates.map((e) => <Line key={e.id} note={rangeText(e.starts, e.ends)}>{e.name}</Line>) : <p className="m">Nothing on the college calendar yet.</p>}</Card>
        </div>
      )}
      <CrewItems title="Waiting on you" />
      <RoomTasks id="work" title="Work to do" />
      <HubCard />
    </>
  );
}

const adder = (add: (text: string) => Promise<boolean>) => async (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const form = e.currentTarget;
  const text = String(new FormData(form).get("text")).trim();
  if (text && (await add(text))) form.reset();
};

function HouseRoom() {
  const { desk, change } = useHouse();
  return (
    <>
      <RoomTasks id="house" title="Around the house" />
      <Card title="Groceries">
        {desk.groceries.length === 0 && <p className="m">Nothing to buy.</p>}
        {desk.groceries.map((x, i) => (
          <div className="li" key={`${x}${i}`}><span className="tx">{x}</span><button aria-label={`Got it: ${x}`} onClick={() => change((d) => ({ ...d, groceries: d.groceries.filter((_, j) => j !== i) }), "Got it.", true)}>Got it</button></div>
        ))}
        <form className="add" onSubmit={adder((text) => change((d) => ({ ...d, groceries: [...d.groceries, text] })))}>
          <input name="text" aria-label="Add a grocery" maxLength={200} placeholder="Coffee" /><button>Add</button>
        </form>
      </Card>
    </>
  );
}

function Goals() {
  const { desk, today, change, finish } = useHouse();
  const set = (id: string, c: Partial<Goal>, say?: string) => change((d) => ({ ...d, goals: d.goals.map((g) => (g.id === id ? { ...g, ...c } : g)) }), say);
  return (
    <>
      <div className="g">
        {desk.goals.map((g) => {
          const over = g.done >= g.total;
          return (
            <Card key={g.id} title={g.name}>
              <p className="m">{over ? "Finished. You did that." : `${g.done} of ${g.total} steps`}</p>
              <div className="meter"><i style={{ width: `${(g.done / g.total) * 100}%` }} /></div>
              {!over && <label>Smallest next step<input key={g.next} defaultValue={g.next} maxLength={300} placeholder="Something you could do in 10 minutes" onBlur={(e) => { const next = e.target.value.trim(); if (next !== g.next) set(g.id, { next }, "Saved."); }} /></label>}
              <div className="r end">
                {!over && <button className="go" onClick={(e) => finish((d) => ({ ...d, goals: d.goals.map((x) => (x.id === g.id ? { ...x, done: x.done + 1 } : x)) }), e.currentTarget)}>Did a step</button>}
                {!over && g.next && <button onClick={() => change((d) => ({ ...d, notes: [...d.notes, { id: crypto.randomUUID(), text: g.next, personId: null, unitId: null, status: "todo", remindOn: today, room: "goals", min: 10 }] }), "It’s on today.", true)}>Put it on today</button>}
                <button aria-label={`Delete the goal: ${g.name}`} onClick={() => change((d) => ({ ...d, goals: d.goals.filter((x) => x.id !== g.id) }), "Deleted.", true)}>Delete</button>
              </div>
            </Card>
          );
        })}
      </div>
      <Card title="Start a goal">
        <form onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const name = String(f.get("name")).trim();
          if (!name) return;
          const goal: Goal = { id: crypto.randomUUID(), name, done: 0, total: Math.min(100, Math.max(1, Math.round(Number(f.get("total")) || 5))), next: String(f.get("next")).trim() };
          if (await change((d) => ({ ...d, goals: [...d.goals, goal] }), "Goal added.")) form.reset();
        }}>
          <div className="pair">
            <label>What’s the goal?<input name="name" required maxLength={200} /></label>
            <label>About how many steps?<input name="total" type="number" min={1} max={100} defaultValue={5} /></label>
            <label>Smallest next step<input name="next" maxLength={300} /></label>
          </div>
          <div className="r end"><button className="go">Add goal</button></div>
        </form>
      </Card>
      <RoomTasks id="goals" title="On the calendar" />
    </>
  );
}

function Tarot() {
  const { desk, today, change } = useHouse();
  const held = desk.cards[today];
  const c = held && MAJOR[held.n];
  const draw = () => change((d) => ({ ...d, cards: { ...d.cards, [today]: drawTarot(d.cards[today]?.n, d.look.reversals, Math.random) } }));
  return (
    <Card title="Today’s card">
      <div className="draw">
        <Drawing svg={drawCard(held?.n ?? null, held?.reversed)} />
        <div>
          {c ? (
            <>
              <h3>{c.name}{held.reversed ? ", reversed" : ""}</h3>
              <p>{held.reversed ? c.down : c.up}</p>
              <p className="gap"><b>To write about:</b> {c.ask}</p>
              {held.n === 3 && <p className="m gap">Portrayed by HRH Venat Xandrii Pierce. She insisted.</p>}
            </>
          ) : <p>Take a breath, think about your day, and draw when you’re ready.</p>}
          <div className="r end">
            <button className={c ? "" : "go"} onClick={draw}>{c ? "Draw again" : "Draw a card"}</button>
            <button aria-pressed={desk.look.reversals} onClick={() => change((d) => ({ ...d, look: { ...d.look, reversals: !d.look.reversals } }))}>Reversals: {desk.look.reversals ? "on" : "off"}</button>
          </div>
        </div>
      </div>
    </Card>
  );
}

/** In the vault if there is one, in the plain file if there isn't. */
function Journal() {
  const { desk, today, change, changePrivate, vault, priv, fresh, sync } = useHouse();
  if (vault === "none") return <Pages key={`${today} ${fresh}`} pages={desk.journal} write={(f) => change((d) => ({ ...d, journal: f(d.journal) }))} note="Saves by itself, on this computer only. Set up the lock in the money or health room to encrypt it." />;
  if (vault === "open" && priv) return <Pages key={`${today} ${fresh}`} pages={priv.journal} write={(f) => changePrivate((p) => ({ ...p, journal: f(p.journal) }))} note={sync.on ? "Saves by itself, encrypted here and in your sync folder." : "Saves by itself, encrypted, on this computer only."} />;
  return vault === "locked" ? <Unlock title="Journal" /> : <Card title="Journal"><p>It’s in your private file, which can’t be read right now. Open the money or health room to see your choices.</p></Card>;
}

type Journals = Private["journal"];
function Pages({ pages, write, note }: { pages: Journals; write(f: (j: Journals) => Journals): Promise<boolean>; note: string }) {
  const { desk, today } = useHouse();
  const [text, setText] = useState(pages[today] ?? "");
  const [state, setState] = useState("");
  /** The saved page these words were typed onto. */
  const base = useRef(text);
  const saving = useRef(0);
  const timer = useRef<number>(undefined);
  const save = async (value: string) => {
    clearTimeout(timer.current);
    if (value === base.current) return;
    const from = base.current;
    base.current = value;
    let put = value;
    saving.current++;
    const ok = await write(({ [today]: had = "", ...rest }) => {
      put = rebase(had, from, value);
      return put.trim() ? { ...rest, [today]: put } : rest;
    });
    saving.current--;
    if (!ok) base.current = from; // Not saved, so the next try isn't skipped.
    else if (put !== value) {
      if (base.current === value) base.current = put;
      setText((t) => rebase(put, value, t));
    }
    setState(ok ? "Saved." : "");
  };
  // Another computer's words can arrive while this page is open.
  const page = pages[today] ?? "";
  useEffect(() => {
    if (saving.current || page === base.current) return;
    const next = rebase(page, base.current, latest.current);
    base.current = page;
    setText(next);
    if (next !== page) timer.current = window.setTimeout(() => save(next), 700);
  }, [page]);
  // Saves what's typed if you leave the room before the pause does.
  const latest = useRef(text);
  latest.current = text;
  useEffect(() => () => void save(latest.current), []);
  const card = desk.look.card ? desk.cards[today] : undefined;
  const past = Object.keys(pages).filter((d) => d !== today).sort().reverse();
  return (
    <Card title="Journal">
      <label>{card ? MAJOR[card.n].ask : "What’s one thing that went okay today?"}
        <textarea rows={7} value={text} onBlur={() => save(text)} onChange={(e) => {
          const v = e.target.value;
          setText(v);
          setState("");
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => save(v), 700);
        }} />
      </label>
      <p className="m" role="status">{state || note}</p>
      {past.length > 0 && (
        <details>
          <summary>Earlier pages ({past.length})</summary>
          {past.map((d) => <article key={d}><h3>{fullDate(d)}, {d.slice(0, 4)}</h3>{desk.look.card && desk.cards[d] && <p className="m">{MAJOR[desk.cards[d].n].name}{desk.cards[d].reversed ? ", reversed" : ""}</p>}<p className="page">{pages[d]}</p></article>)}
        </details>
      )}
    </Card>
  );
}

function Ideas() {
  const { desk, items, today } = useHouse();
  const [answer, setAnswer] = useState<string[] | null>(null);
  const inbox = desk.notes.filter((n) => n.status === "inbox");
  const someday = open(desk).filter((n) => n.status === "todo" && !n.remindOn);
  const quickest = [...items].sort((a, b) => minutesOf(desk, a) - minutesOf(desk, b))[0];
  const evening = onDay(open(desk), today, today).filter((t) => t.part === "evening");
  return (
    <>
      <Card>
        <Helper><small>Simple built-in help. It’s not AI, and nothing you write is sent to one.</small></Helper>
        <div className="r gap">
          <button onClick={() => setAnswer(quickest ? [`Start with “${quickest.title}.” It’s about ${minutesText(minutesOf(desk, quickest))}, and getting one done makes the next one easier.`] : ["Today’s clear. Nothing first, nothing second."])}>What should I do first?</button>
          <button onClick={() => setAnswer(items[0] ? steps(items[0].title, minutesOf(desk, items[0])) : ["Nothing on your plate to break down. Enjoy it."])}>Break a task down</button>
          <button onClick={() => setAnswer(evening.length ? [...evening.map((t) => t.text), "Then stop. Nothing else tonight."] : ["Nothing is set for this evening. Leave it that way if you can."])}>Plan my evening</button>
        </div>
        {answer && <div role="status">{answer.length > 1 ? <ol className="steps">{answer.map((a) => <li key={a}>{a}</li>)}</ol> : <p className="say">{answer[0]}</p>}</div>}
      </Card>
      {inbox[0] && <Sort key={inbox[0].id} note={inbox[0]} left={inbox.length} />}
      {desk.look.card && <Tarot />}
      <Journal />
      <Card title="Someday"><TaskList tasks={someday} room add={{ room: "ideas" }} none="No someday ideas yet." /></Card>
    </>
  );
}

export function Room({ id, dumpAt }: { id: RoomId; dumpAt: number }) {
  switch (id) {
    case "today": return <Today />;
    case "week": return <Week />;
    case "month": return <Month />;
    case "work": return <Work />;
    case "money": return <Behind>{(p) => <Money p={p} />}</Behind>;
    case "health": return <Behind>{(p) => <Health p={p} />}</Behind>;
    case "house": return <HouseRoom />;
    case "goals": return <Goals />;
    case "ideas": return <Ideas />;
    default: return <Home dumpAt={dumpAt} />;
  }
}
