import { StrictMode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { nextUp } from "../../app/lib/desk";
import { addDays, collegeToday } from "../../app/lib/hours";
import type { Hub, SyncStatus, VaultState } from "./bridge";
import { readCalendar } from "./ics";
import { Importer } from "./importer";
import { begin, flattenDesk, flattenPrivate, mergeDesk, mergePrivate, stampDesk, stampPrivate } from "./sync";
import { SyncWindow } from "./syncer";
import { celebrate, Drawing, greeting, paint, Scenery, sceneFor, Strip, Studio } from "./look";
import { type House, HouseContext, TaskForm } from "./parts";
import { adoptJournal, EMPTY_PRIVATE, lockedItems, nextPrivateDue, type Private, privateItems, undoPrivate, withPrivateDefaults } from "./private";
import { fullDate, Room, useVenat } from "./rooms";
import { dayOf, type Desk, energyOn, type Look, open, type Task, tidy, undoTo, withDefaults } from "./state";
import { CodeWindow } from "./vault";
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

function App({ first, firstHub, firstVault, firstSync, shortcut }: { first: Desk; firstHub: Hub; firstVault: VaultState; firstSync: SyncStatus; shortcut: string | null }) {
  const [desk, setDesk] = useState(first);
  const [hub, setHub] = useState(firstHub);
  const [room, setRoom] = useState<RoomId>("home");
  const [menu, setMenu] = useState(false);
  const [studio, setStudio] = useState(false);
  const [allRooms, setAllRooms] = useState(false);
  const [form, setForm] = useState<Partial<Task> | null>(null);
  const [dumpAt, setDumpAt] = useState(0);
  const [said, setSaid] = useState<{ text: string; undo?: () => void; bad?: boolean; id: number } | null>(null);
  const [, tick] = useState(0);
  const saved = useRef(first);
  const [vault, setVault] = useState(firstVault);
  const [priv, setPriv] = useState<Private | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [needsPasscode, setNeeds] = useState(false);
  const [bringing, setBringing] = useState<{ files: File[]; id: number } | null>(null);
  const [fresh, setFresh] = useState(0);
  const [sync, setSync] = useState(firstSync);
  const [syncing, setSyncing] = useState(false);
  const [linkNotes, setLinkNotes] = useState<House["linkNotes"]>({});
  /** Something here that the folder hasn't got. True at first, in case the app closed before sending. */
  const unsent = useRef(true);
  const sendTimer = useRef<{ id: number; since: number } | null>(null);
  const safe = useRef<Private | null>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve());

  const go = (r: RoomId) => { setRoom(r); setMenu(false); setDumpAt(0); scrollTo(0, 0); };
  useEffect(() => {
    window.desk.onHub(setHub);
    window.desk.onDump(() => { go("home"); setForm(null); setBringing(null); setDumpAt(Date.now()); });
    window.desk.vault.onLocked(() => {
      safe.current = null;
      setPriv(null);
      setCode(null);
      setNeeds(false);
      setSaid(null); // It may name something private, or hold it for Undo.
      setVault((v) => (v === "open" ? "locked" : v));
    });
    void syncNow();
    window.desk.sync.onChanged(() => void syncNow());
    // Leaving the window is a good moment to send what's waiting.
    addEventListener("blur", () => sendTimer.current && void syncNow());
    void refreshLinks();
    setInterval(() => void refreshLinks(), 30 * 60_000);
    // Tells the lock someone's here, at most every few seconds.
    let told = 0;
    const here = () => { if (Date.now() - told > 5000) { told = Date.now(); window.desk.vault.active(); } };
    for (const e of ["pointerdown", "keydown", "wheel"]) addEventListener(e, here, { passive: true });
    // A file dropped anywhere opens the import window.
    addEventListener("dragover", (e) => e.preventDefault());
    addEventListener("drop", (e) => {
      e.preventDefault();
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) { setForm(null); setBringing({ files, id: Date.now() }); }
    });
    // Moves the app on to a new day and time of day, and keeps "20 minutes ago" true.
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!said || said.bad) return;
    const t = setTimeout(() => setSaid(null), said.undo ? 9000 : 6000);
    return () => clearTimeout(t);
  }, [said]);

  // Lifted above any open window each time, or a failed save could go unseen.
  const toast = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (toast.current?.matches(":popover-open")) toast.current.hidePopover();
    if (said) toast.current?.showPopover();
  }, [said]);

  const say = (text: string) => setSaid({ text, id: Date.now() });
  /** One save at a time, each starting from the last. Shows a change only once it's saved. */
  const inLine = <T,>(f: () => Promise<T>): Promise<T> => {
    const run = line.current.then(f);
    line.current = run.catch(() => {});
    return run;
  };
  const failed = () => {
    setSaid({ bad: true, id: Date.now(), text: "Couldn’t save that. Check that your disk isn’t full, then try again." });
    return false;
  };
  const keepAsIs = async (next: Desk) => {
    await window.desk.save(next);
    saved.current = next;
    setDesk(next);
  };
  const keep = async (next: Desk) => {
    await keepAsIs(stampDesk(saved.current, next, Date.now()));
    sendSoon();
  };
  /** Sends a few seconds after the last change, or every half minute while they keep coming. */
  const sendSoon = () => {
    unsent.current = true;
    const since = sendTimer.current?.since ?? Date.now();
    if (sendTimer.current) clearTimeout(sendTimer.current.id);
    sendTimer.current = { since, id: window.setTimeout(() => void syncNow(), Math.max(0, Math.min(5000, since + 30_000 - Date.now()))) };
  };
  const syncNow = () =>
    inLine(async () => {
      if (sendTimer.current) clearTimeout(sendTimer.current.id);
      sendTimer.current = null;
      try {
        const got = await window.desk.sync.read();
        if (!got?.ready) return;
        unsent.current ||= got.resend;
        const merged = mergeDesk(saved.current, got.desk);
        if (merged !== saved.current) {
          await keepAsIs(merged);
          unsent.current = true;
          setSaid((s) => (s?.undo ? null : s)); // Undo would take back what just arrived.
        }
        if (safe.current) {
          const p = mergePrivate(safe.current, got.private);
          if (p !== safe.current) await keepPrivate(p, true);
        }
        if (unsent.current && saved.current.sync) {
          const p = safe.current;
          const { sync: meta } = saved.current;
          if (await window.desk.sync.write({ desk: { flat: flattenDesk(saved.current), meta }, private: p?.sync ? { flat: flattenPrivate(p), meta: p.sync } : null })) unsent.current = false;
        }
      } catch {
        // Everything is saved here. It'll go next time.
      } finally {
        setSync(await window.desk.sync.status());
      }
    });
  /** Begins keeping track of changes, unless this computer already was. */
  const track = async (me: string, t: number) => {
    const d = saved.current, p = safe.current;
    if (p && p.sync?.me !== me) await keepPrivate({ ...p, sync: begin(flattenPrivate(p), me, t) }, true);
    if (d.sync?.me !== me) await keepAsIs({ ...saved.current, sync: begin(flattenDesk(saved.current), me, t) });
    unsent.current = true;
  };

  /** Brings linked calendars up to date, quietly. */
  const refreshLinks = async () => {
    for (const { link } of saved.current.calendars) {
      if (!link) continue;
      const r = await window.desk.links.get(link);
      if (!r) continue;
      let problem = r.ok ? null : r.problem;
      if (r.ok) {
        try {
          const day = collegeToday();
          const until = addDays(day, 400);
          const { events } = readCalendar(r.text, addDays(day, -60), until);
          await inLine(async () => {
            const c = saved.current.calendars.find((x) => x.link === link);
            if (c && (c.until !== until || JSON.stringify(c.events) !== JSON.stringify(events)))
              await keep({ ...saved.current, calendars: saved.current.calendars.map((x) => (x === c ? { ...c, on: day, until, events } : x)) });
          });
        } catch {
          problem = "The calendar sent something that couldn’t be read.";
        }
      }
      setLinkNotes((n) => ({ ...n, [link]: { at: problem ? (n[link]?.at ?? null) : Date.now(), problem } }));
    }
  };
  const change: House["change"] = (f, text, undo) =>
    inLine(async () => {
      const before = saved.current;
      const next = tidy(f(before), collegeToday());
      if (safe.current) next.privateDue = nextPrivateDue(safe.current, next.snoozes);
      try {
        await keep(next);
      } catch {
        return failed();
      }
      // Any newer change retires the last Undo, so it can't take back more than it says.
      setSaid(text ? { text, id: Date.now(), undo: undo ? () => change((d) => undoTo(d, before), "Put back.") : undefined } : null);
      return true;
    });

  /** Saves behind the lock, then keeps the "something's due" date outside it true. */
  const keepPrivate = async (to: Private, asIs = false) => {
    const next = asIs || !safe.current ? to : stampPrivate(safe.current, to, Date.now());
    await window.desk.vault.save(next);
    sendSoon();
    safe.current = next;
    setPriv(next);
    const privateDue = nextPrivateDue(next, saved.current.snoozes);
    if (privateDue !== saved.current.privateDue) await keep({ ...saved.current, privateDue });
  };
  const changePrivate: House["changePrivate"] = (f, text, undo) =>
    inLine(async () => {
      const before = safe.current;
      if (!before) {
        setSaid({ bad: true, id: Date.now(), text: "It locked before that could be saved. Unlock and try again." });
        return false;
      }
      try {
        await keepPrivate(f(before));
      } catch {
        return failed();
      }
      setSaid(text ? { text, id: Date.now(), undo: undo ? () => changePrivate((p) => undoPrivate(p, before), "Put back.") : undefined } : null);
      return true;
    });

  /** Takes in what was unlocked, and moves any plain journal pages behind the lock. */
  const opened = async (data: Partial<Private>) => {
    const p = withPrivateDefaults(data);
    const plain = saved.current.journal;
    safe.current = p;
    try {
      if (Object.keys(plain).length) {
        await keepPrivate(adoptJournal(p, plain));
        await keep({ ...saved.current, journal: {} });
      }
    } catch {
      failed(); // Nothing is lost: the plain pages stay put and move next time.
    }
    setPriv(safe.current);
    setVault("open");
  };

  const now = new Date();
  const today = collegeToday(now);
  const { look } = desk;
  const low = energyOn(desk, today) === "low";
  const world = WORLDS[look.world];
  const setLook = (c: Partial<Look>) => change((d) => ({ ...d, look: { ...d.look, ...c } }));
  useLayoutEffect(() => paint(look, low, menu));

  const items = [...(priv ? privateItems(priv, desk.snoozes, today) : vault === "locked" ? lockedItems(desk.privateDue, desk.snoozes, today) : []), ...nextUp({ today, notes: open(desk), snoozes: desk.snoozes, crew: hub.crew })];
  const mine = desk.notes.filter((t) => dayOf(t, today) === today);
  const scene = sceneFor(look, now, mine.filter((t) => t.doneOn).length, mine.filter((t) => !t.doneOn).length);
  const shown = ROOMS.filter((r) => r.id === "home" || r.id === room || (!look.hidden.includes(r.id) && (!low || allRooms || QUIET.includes(r.id))));
  const here = ROOMS.find((r) => r.id === room)!;

  const yay = (saving: Promise<boolean>, el: HTMLElement) => {
    const at = el.getBoundingClientRect();
    saving.then((ok) => ok && celebrate(look, look.calm || low, at));
  };
  // Sends private changes first: they can't go once it's locked.
  const lock = () => { if (sendTimer.current) void syncNow(); void inLine(() => window.desk.vault.lock()); };

  const house: House = {
    desk, today, now, fresh, crew: hub.crew, hub, setHub, items, low, shortcut, change, say, go, edit: setForm,
    finish: (f, el) => yay(change(f, "Nice. That’s off your plate.", true), el),
    finishPrivate: (f, el) => yay(changePrivate(f, "Nice. That’s off your plate.", true), el),
    vault, priv, changePrivate, lock, showCode: setCode, needsPasscode, passcodeSet: () => setNeeds(false),
    created: (passcode) => inLine(async () => {
      const r = await window.desk.vault.create(passcode, EMPTY_PRIVATE);
      if (!r.ok) return r.problem;
      setCode(r.code);
      await opened(EMPTY_PRIVATE);
    }),
    sync, linkNotes, syncNow, refreshLinks,
    startSync: (empty) => inLine(async () => {
      const r = await window.desk.sync.start();
      if (!r.ok) return r.problem;
      await track(r.me, empty ? Date.now() : 0);
      void syncNow();
    }),
    joinSync: (code, passcode) => inLine(async () => {
      const r = await window.desk.sync.join(code, passcode, safe.current ?? EMPTY_PRIVATE);
      if (!r.ok) return r.problem;
      if (!safe.current) await opened(EMPTY_PRIVATE);
      await track(r.me, 0);
      void syncNow();
    }),
    stopSync: async () => setSync(await window.desk.sync.off()),
    unlock: (secret, kind) => inLine(async () => {
      const r = await window.desk.vault.unlock(secret, kind);
      if (!r.ok) return r.problem;
      setNeeds(kind === "code");
      await opened(r.data);
      unsent.current = true; // It may have locked before the last private changes went.
      void syncNow(); // Private changes from other computers wait for this.
      if (kind === "code" || !Object.keys(saved.current.journal).length) say(kind === "code" ? "You’re in. Pick a new passcode in the money or health room." : "Unlocked.");
    }),
    startOver: () => inLine(async () => {
      setVault(await window.desk.vault.reset());
      setSync(await window.desk.sync.status());
      await keepAsIs({ ...saved.current, privateDue: null, sync: undefined });
    }),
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
        {!low && <button className="more bring" onClick={() => { setMenu(false); setBringing({ files: [], id: Date.now() }); }}>Bring things in</button>}
        {!low && <button className="more bring" onClick={() => { setMenu(false); setSyncing(true); }}>{!sync.on ? "Sync: off" : sync.problem ? "Sync needs a look" : "Sync: on"}</button>}
        <Throne asleep={low} seat={world.seat} />
      </aside>
      <div>
        <Strip lock={priv ? lock : undefined} look={look} set={setLook} low={low} open={studio} setOpen={setStudio} wake={() => change((d) => ({ ...d, energy: null, look: { ...d.look, calm: false } }))} />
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
      {bringing && <Importer key={bringing.id} files={bringing.files} close={() => { setBringing(null); setFresh((n) => n + 1); }} />}
      {syncing && <SyncWindow close={() => setSyncing(false)} />}
      {code && <CodeWindow code={code} close={() => setCode(null)} />}
      {form && <TaskForm key={form.id ?? "new"} t={form} close={() => setForm(null)} />}
      <div id="toast" ref={toast} popover="manual" role="status">
        {said && <><span>{said.text}</span>{said.undo && <button onClick={said.undo}>Undo</button>}{said.bad && <button onClick={() => setSaid(null)}>OK</button>}</>}
      </div>
    </HouseContext>
  );
}

const root = createRoot(document.getElementById("root")!);
Promise.all([window.desk.load(), window.desk.hub(), window.desk.shortcut(), window.desk.vault.start(), window.desk.sync.status()]).then(
  ([d, hub, shortcut, vault, sync]) => root.render(<StrictMode><App firstVault={vault} firstSync={sync} first={tidy(withDefaults(d), collegeToday())} firstHub={hub} shortcut={shortcut} /></StrictMode>),
  () => root.render(<main className="in"><h1>The Athenaeum can’t open your notes</h1><p>Nothing was changed. Quit and open it again.</p></main>),
);
