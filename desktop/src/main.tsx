import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { agoText, type CrewSnapshot, type DeskItem, type DeskNote, guessPerson, nextUp, remindDate, splitDump } from "../../app/lib/desk";
import { collegeToday, rangeText } from "../../app/lib/hours";
import { addNotes, bookmark, type Desk, deleteNote, EMPTY, notToday, putAway, start, updateNote } from "./state";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource-variable/inter/wght.css";
import "../../app/app.css";
import "./desk.css";

interface Hub {
  url: string | null;
  state: "off" | "waiting" | "on";
  code: string | null;
  crew: CrewSnapshot | null;
  at: number | null;
  problem: string | null;
}

declare global {
  interface Window {
    desk: {
      load(): Promise<Desk | null>;
      save(d: Desk): Promise<void>;
      shortcut(): Promise<string | null>;
      hub(): Promise<Hub>;
      refresh(): Promise<Hub>;
      connect(url: string): Promise<Hub>;
      disconnect(): Promise<Hub>;
      open(to: string): Promise<void>;
      onHub(f: (h: Hub) => void): void;
      onDump(f: () => void): void;
    };
  }
}

function App({ first, firstHub, shortcut }: { first: Desk; firstHub: Hub; shortcut: string | null }) {
  const [desk, setDesk] = useState(first);
  const [hub, setHub] = useState(firstHub);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [, tick] = useState(0);
  const dump = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    window.desk.onHub(setHub);
    window.desk.onDump(() => dump.current?.focus());
    // Moves the page on to a new day, and keeps "20 minutes ago" true.
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  /** Shows a change only once it's saved, so nothing looks saved when it isn't. */
  const change = async (next: Desk, text: string) => {
    try {
      await window.desk.save(next);
      setDesk(next);
      setSaid({ ok: true, text });
      return true;
    } catch {
      setSaid({ ok: false, text: "Couldn’t save that. Check that your disk isn’t full, then try again." });
      return false;
    }
  };

  const today = collegeToday();
  const { crew } = hub;
  const items = nextUp({ today, notes: desk.notes, snoozes: desk.snoozes, crew });
  const current = desk.focus ? items.find((i) => i.key === desk.focus!.key) : undefined;
  const top = current ?? items[0];
  const rest = items.filter((i) => i !== top);
  const inbox = desk.notes.filter((n) => n.status === "inbox");
  const waiting = desk.notes.filter((n) => n.status === "todo" && (!n.remindOn || n.remindOn > today));
  const later = waiting.filter((n) => n.remindOn).sort((a, b) => a.remindOn!.localeCompare(b.remindOn!));
  const someday = waiting.filter((n) => !n.remindOn);

  return (
    <main>
      {said && <p className={`notice${said.ok ? " ok" : ""}`} role="status">{said.text}</p>}

      {top ? (
        <section className="card next" aria-labelledby="now">
          <p className="muted">{current ? `Where was I? You left off ${agoText(desk.focus!.at, Date.now())}.` : "Next up"}</p>
          <h2 id="now">{top.title}</h2>
          <p className="muted">{top.why}</p>
          {top.link && <button className="ghost" onClick={() => window.desk.open(top.link!.to)}>{top.link.label} in Crew Hub</button>}
          {current && (
            <form className="inline" key={top.key} onSubmit={(e) => {
              e.preventDefault();
              change(bookmark(desk, String(new FormData(e.currentTarget).get("note")).trim(), Date.now()), "Saved. It’ll be here when you get back.");
            }}>
              <label className="grow">Got pulled away? Leave yourself the next step
                <input name="note" maxLength={300} defaultValue={desk.focus!.note} placeholder="Waiting on a price, then email Maya" />
              </label>
              <button className="ghost">Save my place</button>
            </form>
          )}
          <div className="inline">
            {!current && <button className="big" onClick={() => change(start(desk, top.key, Date.now()), "Started.")}>Start this</button>}
            {top.clear && (
              <button className={current ? "big" : "ghost"} onClick={() => change(putAway(desk, top, top.clear!.until, today), "Nice. That’s off your plate.")}>{top.clear.label}</button>
            )}
            <button className="ghost" onClick={() => change(notToday(desk, top, today), "Tomorrow, then.")}>Not today</button>
            {current && <button className="ghost" onClick={() => change({ ...desk, focus: null }, "Put down.")}>Put it down</button>}
          </div>
        </section>
      ) : (
        <section className="card next">
          <h2>Nothing needs you right now</h2>
          <p className="muted">Anything you’ve put off will come back on its own.</p>
        </section>
      )}

      {rest.length > 0 && (
        <details className="card">
          <summary>Show what’s after that ({rest.length})</summary>
          {rest.map((i) => (
            <div className="row" key={i.key}>
              <span className="grow">{i.title}<br /><span className="small muted">{i.why}</span></span>
              <button className="ghost" aria-label={`Do this instead: ${i.title}`} onClick={() => change(start(desk, i.key, Date.now()), "Started.")}>Do this instead</button>
            </div>
          ))}
        </details>
      )}

      <section className="card">
        <h2>Brain dump</h2>
        <form className="stack" onSubmit={async (e) => {
          e.preventDefault();
          const r = splitDump(dump.current!.value);
          if (!r.ok) return setSaid({ ok: false, text: r.reason });
          const text = r.lines.length === 1 ? "Got it. It’s out of your head." : `Got all ${r.lines.length}. They’re out of your head.`;
          if (await change(addNotes(desk, r.lines, () => crypto.randomUUID()), text)) dump.current!.value = "";
        }}>
          <label>Get it out of your head, one thing per line
            <textarea ref={dump} rows={3} placeholder={"Theo needs gloves\nmove Thursday’s shift\nemail about budget"}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.form!.requestSubmit(); }} />
          </label>
          <div className="inline mid">
            <button>Save</button>
            {shortcut && <span className="small muted">{shortcut} brings you here from any app</span>}
          </div>
        </form>
      </section>

      {inbox[0] && <Sort key={inbox[0].id} note={inbox[0]} left={inbox.length} crew={crew} today={today}
        onBad={() => setSaid({ ok: false, text: "Pick a date from today on." })}
        onSort={(c) => change(updateNote(desk, inbox[0].id, { ...c, status: "todo" }),
          !c.remindOn ? "Saved in Someday." : c.remindOn === today ? "It’s in Next up." : `It’ll come back ${rangeText(c.remindOn, c.remindOn)}.`)}
        onDelete={() => change(deleteNote(desk, inbox[0].id), "Deleted.")} />}

      {[{ title: "Coming back later", notes: later }, { title: "Someday", notes: someday }].map((g) => g.notes.length > 0 && (
        <details className="card" key={g.title}>
          <summary>{g.title} ({g.notes.length})</summary>
          {g.notes.map((n) => (
            <div className="row" key={n.id}>
              <span className="grow">{n.text}<br /><span className="small muted">{[
                n.remindOn && rangeText(n.remindOn, n.remindOn),
                crew?.people.find((p) => p.id === n.personId)?.name,
                crew?.units.find((u) => u.id === n.unitId)?.name,
              ].filter(Boolean).join(" · ")}</span></span>
              <button className="ghost" aria-label={`Do now: ${n.text}`} onClick={() => change(updateNote(desk, n.id, { remindOn: today }), "It’s in Next up.")}>Do now</button>
              <button className="ghost" aria-label={`Delete: ${n.text}`} onClick={() => change(deleteNote(desk, n.id), "Deleted.")}>Delete</button>
            </div>
          ))}
        </details>
      ))}

      <HubCard hub={hub} setHub={setHub} />
    </main>
  );
}

function Sort({ note, left, crew, today, onSort, onDelete, onBad }: {
  note: DeskNote; left: number; crew: CrewSnapshot | null; today: string;
  onSort(c: Pick<DeskNote, "personId" | "unitId" | "remindOn">): void; onDelete(): void; onBad(): void;
}) {
  const [person, setPerson] = useState<string | null>(null);
  const [unit, setUnit] = useState("");
  const [date, setDate] = useState("");
  // Follows the guess until you choose, so it still works if Crew Hub loads late.
  const personId = person ?? guessPerson(note.text, crew?.people ?? []) ?? "";
  const go = (when: string) => {
    const remindOn = remindDate(when, date, today);
    if (remindOn === undefined) return onBad();
    onSort({ personId: personId || null, unitId: unit || null, remindOn });
  };
  return (
    <section className="card" aria-labelledby="sort">
      <h2 id="sort">Sort it{left > 1 ? ` (${left} to go)` : ""}</h2>
      <p className="quote">{note.text}</p>
      <div className="stack">
        {crew && (
          <div className="inline">
            <label>About someone?
              <select value={personId} onChange={(e) => setPerson(e.target.value)}>
                <option value="">Nobody</option>
                {crew.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label>About a unit?
              <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="">No unit</option>
                {crew.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
          </div>
        )}
        <strong className="small" id="when">When should it come back?</strong>
        <div className="inline" role="group" aria-labelledby="when">
          <button onClick={() => go("today")}>Today</button>
          <button onClick={() => go("tomorrow")}>Tomorrow</button>
          <button onClick={() => go("week")}>Next week</button>
          <button className="ghost" onClick={() => go("someday")}>Someday</button>
        </div>
        <div className="inline">
          <label>Or a date<input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <button className="ghost" onClick={() => go("date")}>Use that date</button>
        </div>
        <div><button className="ghost" onClick={onDelete}>Never mind, delete it</button></div>
      </div>
    </section>
  );
}

function HubCard({ hub, setHub }: { hub: Hub; setHub(h: Hub): void }) {
  const [url, setUrl] = useState(hub.url ?? "");
  return (
    <section className="card">
      <h2>Crew Hub</h2>
      {hub.problem && <p className="notice" role="alert">{hub.problem}</p>}
      {hub.state === "on" && (
        <>
          <p className="muted">Connected as {hub.crew?.name}. Updated {hub.at ? agoText(hub.at, Date.now()) : "never"}.</p>
          <div className="inline">
            <button className="ghost" onClick={() => window.desk.open("/")}>Open Crew Hub</button>
            <button className="ghost" onClick={async () => setHub(await window.desk.refresh())}>Check now</button>
            <button className="ghost" onClick={async () => setHub(await window.desk.disconnect())}>Disconnect</button>
          </div>
        </>
      )}
      {hub.state === "waiting" && (
        <>
          <p>Crew Hub opened in your browser. Approve this computer there if it shows this code:</p>
          <p className="num code">{hub.code}</p>
          <p className="muted">Had to sign in first? Sign in, come back here, and press Open it again.</p>
          <div className="inline">
            <button onClick={async () => setHub(await window.desk.connect(hub.url!))}>Open it again</button>
            <button className="ghost" onClick={async () => setHub(await window.desk.disconnect())}>Cancel</button>
          </div>
        </>
      )}
      {hub.state === "off" && (
        <form className="stack" onSubmit={async (e) => { e.preventDefault(); setHub(await window.desk.connect(url)); }}>
          <p className="muted">Connect to see hours to approve, crew who are behind, open Lead spots and dates. My Desk only reads Crew Hub. Your notes stay on this computer.</p>
          <label>Crew Hub’s web address
            <input value={url} onChange={(e) => setUrl(e.target.value)} required placeholder="http://localhost:5173 for the demo" />
          </label>
          <div><button>Connect</button></div>
        </form>
      )}
    </section>
  );
}

const root = createRoot(document.getElementById("root")!);
Promise.all([window.desk.load(), window.desk.hub(), window.desk.shortcut()]).then(
  ([d, hub, shortcut]) => root.render(<StrictMode><App first={d ?? EMPTY} firstHub={hub} shortcut={shortcut} /></StrictMode>),
  () => root.render(<main><h1>My Desk can’t open your notes</h1><p>Nothing was changed. Quit and open it again.</p></main>),
);
