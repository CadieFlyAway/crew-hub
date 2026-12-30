import { StrictMode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { nextUp } from "../../app/lib/desk";
import { collegeToday } from "../../app/lib/hours";
import type { Hub } from "./bridge";
import { celebrate, Drawing, greeting, paint, Scenery, sceneFor, Strip, Studio } from "./look";
import { type House, HouseContext, TaskForm } from "./parts";
import { fullDate, Room, useVenat } from "./rooms";
import { dayOf, type Desk, energyOn, type Look, open, type Task, tidy, undoTo, withDefaults } from "./state";
import { venatPortrait } from "./worlds/venat";
import { ROOMS, type RoomId, roomName, WORLDS } from "./worlds/worlds";
import "@fontsource/nunito-sans/latin-400.css";
import "@fontsource/nunito-sans/latin-600.css";
import "@fontsource/nunito-sans/latin-700.css";
import "@fontsource/bellefair/latin-400.css";
import "@fontsource/limelight/latin-400.css";
import "@fontsource/anton/latin-400.css";
import "@fontsource/almendra/latin-700.css";
import "@fontsource/chakra-petch/latin-700.css";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "@fontsource/saira-condensed/latin-700.css";
import "./athenaeum.css";

/** Low battery keeps only these in the menu. */
const QUIET: RoomId[] = ["home", "today", "ideas"];

function Throne({ asleep, seat }: { asleep: boolean; seat: string }) {
  const venat = useVenat();
  return (
    <button className="throne" onClick={venat}>
      <Drawing svg={venatPortrait(asleep)} />
      <span><small>HRH</small><b>Venat Xandrii Pierce</b><small>{seat}. Tenured.</small></span>
    </button>
  );
}

function App({ first, firstHub, shortcut }: { first: Desk; firstHub: Hub; shortcut: string | null }) {
  const [desk, setDesk] = useState(first);
  const [hub, setHub] = useState(firstHub);
  const [room, setRoom] = useState<RoomId>("home");
  const [menu, setMenu] = useState(false);
  const [studio, setStudio] = useState(false);
  const [allRooms, setAllRooms] = useState(false);
  const [form, setForm] = useState<Partial<Task> | null>(null);
  const [dumpAt, setDumpAt] = useState(0);
  const [said, setSaid] = useState<{ text: string; undo?: Desk; bad?: boolean; id: number } | null>(null);
  const [, tick] = useState(0);
  const saved = useRef(first);
  const line = useRef<Promise<unknown>>(Promise.resolve());

  const go = (r: RoomId) => { setRoom(r); setMenu(false); setDumpAt(0); scrollTo(0, 0); };
  useEffect(() => {
    window.desk.onHub(setHub);
    window.desk.onDump(() => { go("home"); setForm(null); setDumpAt(Date.now()); });
    // Moves the app on to a new day and time of day, and keeps "20 minutes ago" true.
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!said || said.bad) return;
    const t = setTimeout(() => setSaid(null), said.undo ? 9000 : 6000);
    return () => clearTimeout(t);
  }, [said]);

  const say = (text: string) => setSaid({ text, id: Date.now() });
  /** One save at a time, each starting from the last. Shows a change only once it's saved. */
  const change: House["change"] = (f, text, undo) => {
    const run = line.current.then(async () => {
      const before = saved.current;
      const next = tidy(f(before), collegeToday());
      try {
        await window.desk.save(next);
      } catch {
        setSaid({ bad: true, id: Date.now(), text: "Couldn’t save that. Check that your disk isn’t full, then try again." });
        return false;
      }
      saved.current = next;
      setDesk(next);
      // Any newer change retires the last Undo, so it can't take back more than it says.
      setSaid(text ? { text, id: Date.now(), undo: undo ? before : undefined } : null);
      return true;
    });
    line.current = run;
    return run;
  };

  const now = new Date();
  const today = collegeToday(now);
  const { look } = desk;
  const low = energyOn(desk, today) === "low";
  const world = WORLDS[look.world];
  const setLook = (c: Partial<Look>) => change((d) => ({ ...d, look: { ...d.look, ...c } }));
  useLayoutEffect(() => paint(look, low, menu));

  const items = nextUp({ today, notes: open(desk), snoozes: desk.snoozes, crew: hub.crew });
  const mine = desk.notes.filter((t) => dayOf(t, today) === today);
  const scene = sceneFor(look, now, mine.filter((t) => t.doneOn).length, mine.filter((t) => !t.doneOn).length);
  const shown = ROOMS.filter((r) => r.id === "home" || r.id === room || (!look.hidden.includes(r.id) && (!low || allRooms || QUIET.includes(r.id))));
  const here = ROOMS.find((r) => r.id === room)!;

  const house: House = {
    desk, today, now, crew: hub.crew, hub, setHub, items, low, shortcut, change, say, go, edit: setForm,
    finish: async (f, el) => {
      const at = el.getBoundingClientRect();
      if (await change(f, "Nice. That’s off your plate.", true)) celebrate(look, look.calm || low, at);
    },
  };

  return (
    <HouseContext value={house}>
      <div id="bar"><span className="logo">The Athenaeum</span><button id="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>Rooms</button></div>
      <aside>
        <div className="logo">The Athenaeum</div>
        <nav id="nav" aria-label="Rooms">
          {shown.map((r) => (
            <a key={r.id} href={`#${r.id}`} aria-current={r.id === room ? "page" : undefined} onClick={(e) => { e.preventDefault(); go(r.id); }}>
              <span className="ic" style={{ "--c": r.color } as React.CSSProperties}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={r.icon} /></svg></span>
              <span><b>{roomName(look.world, r.id)}</b><small>{r.about}</small></span>
            </a>
          ))}
          {low && <button className="more" onClick={() => setAllRooms(!allRooms)}>{allRooms ? "Show fewer rooms" : "Show all rooms"}</button>}
        </nav>
        <Throne asleep={low} seat={world.seat} />
      </aside>
      <div>
        <Strip look={look} set={setLook} low={low} open={studio} setOpen={setStudio} wake={() => change((d) => ({ ...d, energy: null, look: { ...d.look, calm: false } }))} />
        {studio && <Studio look={look} set={setLook} scene={scene} close={() => setStudio(false)} />}
        <main>
          <div className={`top${room === "home" ? " big" : ""}`}>
            <Scenery world={look.world} scene={scene} />
            <div className="t"><div className="plate"><h1>{room === "home" ? greeting(now) : roomName(look.world, room)}</h1><p>{room === "home" ? `${fullDate(today)}. One thing at a time.` : here.about}</p></div></div>
          </div>
          <div className="in">
            {hub.problem && room !== "work" && <p className="problem" role="alert">{hub.problem}</p>}
            <Room id={room} dumpAt={dumpAt} />
          </div>
        </main>
      </div>
      {form && <TaskForm key={form.id ?? "new"} t={form} close={() => setForm(null)} />}
      <div id="toast" role="status">
        {said && <><span>{said.text}</span>{said.undo && <button onClick={() => { const b = said.undo!; change((d) => undoTo(d, b), "Put back."); }}>Undo</button>}{said.bad && <button onClick={() => setSaid(null)}>OK</button>}</>}
      </div>
    </HouseContext>
  );
}

const root = createRoot(document.getElementById("root")!);
Promise.all([window.desk.load(), window.desk.hub(), window.desk.shortcut()]).then(
  ([d, hub, shortcut]) => root.render(<StrictMode><App first={tidy(withDefaults(d), collegeToday())} firstHub={hub} shortcut={shortcut} /></StrictMode>),
  () => root.render(<main className="in"><h1>The Athenaeum can’t open your notes</h1><p>Nothing was changed. Quit and open it again.</p></main>),
);
