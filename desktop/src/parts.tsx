/** Pieces shared by the rooms. */
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { type CrewSnapshot, type DeskItem, guessPerson, remindDate } from "../../app/lib/desk";
import { rangeText } from "../../app/lib/hours";
import type { Hub, SyncStatus, VaultState } from "./bridge";
import type { Private } from "./private";
import { type Desk, dayOf, deleteNote, later, minutesText, type Part, saveTask, setDone, type Task, updateNote } from "./state";
import { type RoomId, roomName, WORLDS } from "./worlds/worlds";

/** Everything a room needs. */
export interface House {
  desk: Desk;
  today: string;
  now: Date;
  crew: CrewSnapshot | null;
  hub: Hub;
  setHub(h: Hub): void;
  /** What needs attention, most pressing first. */
  items: DeskItem[];
  low: boolean;
  shortcut: string | null;
  /** Saves a change, then says so. False if it couldn't be saved. `undo` offers to take it back. */
  change(f: (d: Desk) => Desk, say?: string, undo?: boolean): Promise<boolean>;
  say(text: string): void;
  /** Goes up when an import lands, so an open journal page picks up new words. */
  fresh: number;
  go(room: RoomId): void;
  /** Opens the task form, blank except for what's given. */
  edit(t: Partial<Task>): void;
  finish(f: (d: Desk) => Desk, at: HTMLElement): void;
  vault: VaultState;
  /** What's behind the lock, while it's open. */
  priv: Private | null;
  changePrivate(f: (p: Private) => Private, say?: string, undo?: boolean): Promise<boolean>;
  finishPrivate(f: (p: Private) => Private, at: HTMLElement): void;
  /** These say what went wrong, or nothing. */
  created(passcode: string): Promise<string | void>;
  unlock(secret: string, kind: "passcode" | "code"): Promise<string | void>;
  startOver(): Promise<void>;
  lock(): void;
  sync: SyncStatus;
  syncNow(): Promise<void>;
  /** The first computer, or one coming back. */
  startSync(empty: boolean): Promise<string | void>;
  joinSync(code: string, passcode: string): Promise<string | void>;
  stopSync(): Promise<void>;
  /** How each linked calendar's last check went. */
  linkNotes: Record<string, { at: number | null; problem: string | null }>;
  refreshLinks(): Promise<void>;
  showCode(code: string): void;
  /** Opened with the recovery code, so it's time for a new passcode. */
  needsPasscode: boolean;
  passcodeSet(): void;
}
export const HouseContext = createContext<House>(null!);
export const useHouse = () => useContext(HouseContext);

export const PARTS: [Part, string][] = [["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"]];
export const TASK_ROOMS: RoomId[] = ["work", "house", "goals", "ideas"];

export const Card = ({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) => (
  <section className={`card ${className}`}>{title && <h2>{title}</h2>}{children}</section>
);
export const Line = ({ children, note }: { children: ReactNode; note?: ReactNode }) => <div className="li"><span className="tx">{children}</span><span className="m">{note}</span></div>;

export function TaskRow({ t, day, room }: { t: Task; day?: boolean; room?: boolean }) {
  const { desk, today, crew, change, finish, edit } = useHouse();
  const on = dayOf(t, today);
  const meta = [
    day && (t.remindOn && t.remindOn < today && !t.doneOn ? `From ${rangeText(t.remindOn, t.remindOn)}` : on ? (on === today ? "Today" : rangeText(on, on)) : "Someday"),
    room && t.room && roomName(desk.look.world, t.room),
    crew?.people.find((p) => p.id === t.personId)?.name,
    crew?.units.find((u) => u.id === t.unitId)?.name,
    t.min && minutesText(t.min),
  ].filter(Boolean).join(" · ");
  return (
    <div className={`task${t.doneOn ? " done" : ""}`}>
      <button className="ck" aria-pressed={!!t.doneOn} aria-label={`Done: ${t.text}`}
        onClick={(e) => (t.doneOn ? change((d) => setDone(d, t.id, null), "Back on the list.") : finish((d) => setDone(d, t.id, today), e.currentTarget))}><i /></button>
      <button className="tx" aria-label={`Change: ${t.text}`} onClick={() => edit(t)}>{t.text}<small>{meta}</small></button>
      {!t.doneOn && t.remindOn && <button className="mv" aria-label={`Move to the next day: ${t.text}`} onClick={() => change((d) => later(d, t, today), "Moved a day.", true)}>Later</button>}
    </div>
  );
}

export function TaskList({ tasks, add, none = "Nothing here. That’s allowed.", ...show }: { tasks: Task[]; add?: Partial<Task>; none?: string; day?: boolean; room?: boolean }) {
  const { edit } = useHouse();
  return (
    <>
      {tasks.length ? tasks.map((t) => <TaskRow key={t.id} t={t} {...show} />) : none && <p className="m">{none}</p>}
      {add && <div className="r end"><button onClick={() => edit(add)}>Add something</button></div>}
    </>
  );
}

/** Tasks that live in one room: dated ones first, then someday. */
export function RoomTasks({ id, title }: { id: RoomId; title: string }) {
  const { desk, today } = useHouse();
  const at = (t: Task) => dayOf(t, today) ?? "9999";
  const mine = desk.notes.filter((n) => n.room === id && n.status === "todo").sort((a, b) => at(a).localeCompare(at(b)));
  return <Card title={title}><TaskList tasks={mine} day add={{ room: id, remindOn: today }} /></Card>;
}

const MINUTES = [5, 10, 15, 30, 45, 60, 90, 120, 180];

/** The one form for adding or changing a task. */
export function TaskForm({ t, close }: { t: Partial<Task>; close(): void }) {
  const { desk, crew, today, change } = useHouse();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => box.current?.showModal(), []);
  const isNew = !t.id;
  return (
    <dialog ref={box} onClose={close} aria-labelledby="form-title">
      <form onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const get = (k: string) => String(f.get(k) ?? "") || null;
        const text = get("text")?.trim();
        if (!text) return;
        const next: Task = {
          id: t.id ?? crypto.randomUUID(), text, status: "todo", room: get("room") as RoomId | null, remindOn: get("on"), part: get("part") as Part | null,
          min: Number(get("min")), personId: crew ? get("person") : (t.personId ?? null), unitId: t.unitId ?? null, doneOn: t.doneOn ?? null,
        };
        if (await change((d) => saveTask(d, next), isNew ? "Added." : "Saved.")) box.current?.close();
      }}>
        <h2 id="form-title">{isNew ? "Add something" : "Change it"}</h2>
        <label>What is it?<input name="text" required maxLength={500} defaultValue={t.text} autoFocus /></label>
        <div className="pair">
          <label>Day (blank means someday)<input type="date" name="on" defaultValue={t.remindOn ?? ""} /></label>
          <label>Part of the day<select name="part" defaultValue={t.part ?? ""}><option value="">Any time</option>{PARTS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label>How long?<select name="min" defaultValue={t.min ?? 10}>{MINUTES.map((m) => <option key={m} value={m}>{minutesText(m)}</option>)}</select></label>
          <label>Room<select name="room" defaultValue={t.room ?? ""}><option value="">No room</option>{TASK_ROOMS.map((r) => <option key={r} value={r}>{roomName(desk.look.world, r)}</option>)}</select></label>
          {crew && <label>About someone?<select name="person" defaultValue={t.personId ?? ""}><option value="">Nobody</option>{crew.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        </div>
        <div className="r end">
          <button className="go">Save</button>
          {t.remindOn !== today && !isNew && !t.doneOn && <button type="button" onClick={async () => (await change((d) => updateNote(d, t.id!, { remindOn: today, status: "todo" }), "It’s on today.")) && box.current?.close()}>Do it today</button>}
          {!isNew && <button type="button" onClick={async () => (await change((d) => deleteNote(d, t.id!), "Deleted.", true)) && box.current?.close()}>Delete</button>}
          <button type="button" onClick={() => box.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}

/** Brain-dumped lines, sorted one at a time. */
export function Sort({ note, left }: { note: Task; left: number }) {
  const { desk, crew, today, change, say } = useHouse();
  const [person, setPerson] = useState<string | null>(null);
  const [room, setRoom] = useState("");
  const [min, setMin] = useState(10);
  const [date, setDate] = useState("");
  // Follows the guess until you choose, so it still works if Crew Hub loads late.
  const personId = person ?? guessPerson(note.text, crew?.people ?? []) ?? "";
  const go = (when: string) => {
    const remindOn = remindDate(when, date, today);
    if (remindOn === undefined) return say("Pick a date from today on.");
    change((d) => updateNote(d, note.id, { personId: personId || null, room: (room || (personId ? "work" : null)) as RoomId | null, min, remindOn, status: "todo" }),
      !remindOn ? "Saved for someday." : remindOn === today ? "It’s on today." : `It’ll come back ${rangeText(remindOn, remindOn)}.`, true);
  };
  return (
    <Card title={`Sort it${left > 1 ? ` (${left} to go)` : ""}`}>
      <p className="quote">{note.text}</p>
      <div className="pair">
        <label>Room<select value={room} onChange={(e) => setRoom(e.target.value)}><option value="">{personId ? roomName(desk.look.world, "work") : "No room"}</option>{TASK_ROOMS.map((r) => <option key={r} value={r}>{roomName(desk.look.world, r)}</option>)}</select></label>
        <label>How long?<select value={min} onChange={(e) => setMin(Number(e.target.value))}>{MINUTES.map((m) => <option key={m} value={m}>{minutesText(m)}</option>)}</select></label>
        {crew && <label>About someone?<select value={personId} onChange={(e) => setPerson(e.target.value)}><option value="">Nobody</option>{crew.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      </div>
      <p className="ask" id="when">When should it come back?</p>
      <div className="r" role="group" aria-labelledby="when">
        <button className="go" onClick={() => go("today")}>Today</button>
        <button onClick={() => go("tomorrow")}>Tomorrow</button>
        <button onClick={() => go("week")}>Next week</button>
        <button onClick={() => go("someday")}>Someday</button>
      </div>
      <div className="r end">
        <input type="date" aria-label="Or a date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
        <button onClick={() => go("date")}>Use that date</button>
        <button onClick={() => change((d) => deleteNote(d, note.id), "Tossed.", true)}>Toss it</button>
      </div>
    </Card>
  );
}

export const Helper = ({ children }: { children?: ReactNode }) => {
  const { desk } = useHouse();
  const w = WORLDS[desk.look.world];
  return (
    <div className="r">
      <span className="drawing wick" dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 64 64" aria-hidden="true">${w.face}</svg>` }} />
      <div><h2 className="flat">{w.helper}</h2>{children}</div>
    </div>
  );
};
