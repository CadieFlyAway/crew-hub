/** The lock, and the rooms behind it. */
import { type FormEvent, useEffect, useRef, useState } from "react";
import { rangeText } from "../../app/lib/hours";
import { Drawing } from "./look";
import { Card, useHouse } from "./parts";
import {
  byDue, type Due, dueText, moneyText, parseMoney, type Private, type Repeat, saveDue, setDay, settle, settleLabel, sleepAverage, spentThisWeek,
} from "./private";
import { roomName, WORLDS } from "./worlds/worlds";
import { venatPortrait } from "./worlds/venat";

const values = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  return (k: string) => String(f.get(k) ?? "");
};

/** Runs one lock step at a time and shows what went wrong. */
export function useStep() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const run = async (f: () => Promise<string | void>) => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      setProblem((await f()) || "");
    } catch {
      setProblem("That didn’t work. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, run, setProblem, trouble: problem && <p className="problem" role="alert">{problem}</p> };
}

export const Secret = ({ label, name, focus }: { label: string; name: string; focus?: boolean }) => (
  <label>{label}<input type="password" name={name} required maxLength={200} autoComplete="off" autoFocus={focus} /></label>
);

const Guard = () => <Drawing svg={venatPortrait(false)} className="guard" />;

function SetUp() {
  const { created } = useHouse();
  const { busy, run, setProblem, trouble } = useStep();
  return (
    <Card title="Set up your lock" className="lock">
      <Guard />
      <p>One passcode for money, health and your journal. They’re encrypted, so the file is unreadable without it. Everything else stays open and quick.</p>
      <form onSubmit={(e) => {
        const get = values(e);
        if (get("a") !== get("b")) return setProblem("Those two don’t match. Try again.");
        run(() => created(get("a")));
      }}>
        <div className="pair"><Secret label="New passcode" name="a" /><Secret label="Same one again" name="b" /></div>
        <p className="m gap">At least 6 characters. A short phrase is stronger than a number, and easier to remember.</p>
        {trouble}
        <div className="r end"><button className="go" disabled={busy}>{busy ? "Locking…" : "Lock these rooms"}</button></div>
      </form>
    </Card>
  );
}

export function Unlock({ title = "Locked" }: { title?: string }) {
  const { unlock, startOver } = useHouse();
  const [code, setCode] = useState(false);
  const [sure, setSure] = useState(false);
  const { busy, run, trouble } = useStep();
  return (
    <Card title={title} className="lock">
      <Guard />
      <p>Her Royal Highness is guarding this.</p>
      <form key={String(code)} onSubmit={(e) => { const get = values(e); run(() => unlock(get("secret"), code ? "code" : "passcode")); }}>
        {code
          ? <label>Recovery code<input name="secret" required autoFocus autoComplete="off" spellCheck={false} maxLength={60} /></label>
          : <Secret label="Passcode" name="secret" focus={title === "Locked"} />}
        {trouble}
        <div className="r end">
          <button className="go" disabled={busy}>{busy ? "Checking…" : "Unlock"}</button>
          <button type="button" onClick={() => { setCode(!code); setSure(false); }}>{code ? "Use my passcode" : "I forgot it"}</button>
          {code && !sure && <button type="button" onClick={() => setSure(true)}>I don’t have the code either</button>}
        </div>
      </form>
      {sure && <StartOver go={() => run(startOver)} />}
    </Card>
  );
}

const StartOver = ({ go }: { go(): void }) => (
  <div className="gap">
    <p>Without the passcode or the code, nobody can open what’s in here, including the people who made this app. You can start over with empty rooms. The old file is set aside, not deleted, in case the code turns up.</p>
    <div className="r end"><button onClick={go}>Start over with empty rooms</button></div>
  </div>
);

function Damaged() {
  const { startOver } = useHouse();
  const { run, trouble } = useStep();
  return (
    <Card title="Your private file can’t be read">
      <p>Nothing was changed or deleted. If you have a backup of this computer, restore vault.json from it. Or start over with empty rooms; the damaged file is set aside.</p>
      {trouble}
      <div className="r end"><button onClick={() => run(startOver)}>Start over with empty rooms</button></div>
    </Card>
  );
}

/** Shows what's behind the lock, or the lock. */
export function Behind({ children }: { children: (p: Private) => React.ReactNode }) {
  const { vault, priv } = useHouse();
  if (vault === "open" && priv) return children(priv);
  return vault === "none" ? <SetUp /> : vault === "damaged" ? <Damaged /> : <Unlock />;
}

/** The only time the recovery code is shown. */
export function CodeWindow({ code, close }: { code: string; close(): void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => box.current?.showModal(), []);
  return (
    <dialog ref={box} onCancel={(e) => e.preventDefault()} onClose={close} aria-labelledby="code-title">
      <h2 id="code-title">Save your recovery code</h2>
      <p>If you ever forget your passcode, this is the only other way in. It won’t be shown again.</p>
      <p className="n secret">{code}</p>
      <p className="m">Put it somewhere that isn’t this computer: a password manager, your phone, or paper in a drawer.</p>
      <div className="r end">
        <button onClick={async () => { await window.desk.vault.copy(); setCopied(true); }}>{copied ? "Copied" : "Copy it"}</button>
        <button className="go" onClick={() => box.current?.close()}>I saved it</button>
      </div>
    </dialog>
  );
}

function LockSettings({ p }: { p: Private }) {
  const { changePrivate, lock, say, showCode, needsPasscode, passcodeSet } = useHouse();
  const pass = useStep();
  const code = useStep();
  return (
    <Card className="settings">
      <div className="r">
        <button className="go" onClick={lock}>Lock now</button>
        <label className="r">Lock by itself after
          <select value={p.lockAfter} onChange={(e) => { const lockAfter = Number(e.target.value); changePrivate((x) => ({ ...x, lockAfter }), "Saved."); }}>
            {[5, 15, 30, 60].map((m) => <option key={m} value={m}>{m} quiet minutes</option>)}
          </select>
        </label>
      </div>
      <details open={needsPasscode || undefined}>
        <summary>{needsPasscode ? "Pick a new passcode" : "Change my passcode"}</summary>
        <form onSubmit={(e) => {
          const get = values(e);
          const form = e.currentTarget;
          if (get("a") !== get("b")) return pass.setProblem("Those two don’t match. Try again.");
          pass.run(async () => {
            const r = await window.desk.vault.passcode(get("now"), get("a"));
            if (!r.ok) return r.problem;
            form.reset();
            passcodeSet();
            say("New passcode set.");
          });
        }}>
          <div className="pair">{!needsPasscode && <Secret label="Passcode now" name="now" />}<Secret label="New passcode" name="a" /><Secret label="Same one again" name="b" /></div>
          {pass.trouble}
          <div className="r end"><button disabled={pass.busy}>Change passcode</button></div>
        </form>
      </details>
      <details>
        <summary>Make a new recovery code</summary>
        <form onSubmit={(e) => {
          const get = values(e);
          const form = e.currentTarget;
          code.run(async () => {
            const r = await window.desk.vault.code(get("now"));
            if (!r.ok) return r.problem;
            form.reset();
            showCode(r.code);
          });
        }}>
          <p className="m">The old code stops working.</p>
          {!needsPasscode && <Secret label="Passcode" name="now" />}
          {code.trouble}
          <div className="r end"><button disabled={code.busy}>Make a new code</button></div>
        </form>
      </details>
      <p className="m">It also locks when Windows locks or sleeps. While it’s locked, the app can still say something private is due, but never what.</p>
    </Card>
  );
}

const REPEATS: [Repeat, string][] = [["once", "Just once"], ["day", "Every day"], ["week", "Every week"], ["month", "Every month"], ["year", "Every year"]];

function DueForm({ d, close }: { d: Partial<Due> & { room: Due["room"] }; close(): void }) {
  const { changePrivate, today } = useHouse();
  const [problem, setProblem] = useState("");
  const [trial, setTrial] = useState(!!d.trial);
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => box.current?.showModal(), []);
  const money = d.room === "money";
  return (
    <dialog ref={box} onClose={close} aria-labelledby="due-title">
      <form onSubmit={async (e) => {
        const get = values(e);
        const name = get("name").trim();
        const amount = money ? parseMoney(get("amount")) : null;
        if (amount === undefined) return setProblem("Write the amount like 42 or 14.99.");
        if (!name) return;
        const next = { id: d.id ?? crypto.randomUUID(), room: d.room, name, amount, due: get("due"), repeat: trial ? "once" as const : (get("repeat") as Repeat), trial, last: d.last ?? null };
        if (await changePrivate((p) => saveDue(p, next), d.id ? "Saved." : "Added.")) box.current?.close();
      }}>
        <h2 id="due-title">{d.id ? "Change it" : money ? "Add a bill" : "Add something for me"}</h2>
        <label>{money ? "What’s it for?" : "What is it?"}<input name="name" required maxLength={200} defaultValue={d.name} autoFocus placeholder={money ? "Electric" : "Evening meds, dentist, refill"} /></label>
        <div className="pair">
          {money && <label>How much? (you can skip this)<input name="amount" inputMode="decimal" defaultValue={d.amount != null ? (d.amount / 100).toFixed(2) : ""} /></label>}
          <label>{trial ? "Charges on" : money ? "Due" : "Next one"}<input type="date" name="due" required defaultValue={d.due ?? today} /></label>
          {!trial && <label>How often?<select name="repeat" defaultValue={d.repeat ?? (money ? "month" : "once")}>{REPEATS.filter(([v]) => !money || v !== "day").map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>}
        </div>
        {money && <label className="check"><input type="checkbox" checked={trial} onChange={(e) => setTrial(e.target.checked)} />It’s a free trial to cancel</label>}
        {problem && <p className="problem" role="alert">{problem}</p>}
        <div className="r end">
          <button className="go">Save</button>
          {d.id && <button type="button" onClick={async () => (await changePrivate((p) => ({ ...p, dues: p.dues.filter((x) => x.id !== d.id) }), "Deleted.", true)) && box.current?.close()}>Delete</button>}
          <button type="button" onClick={() => box.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}

const OFTEN: Record<Repeat, string> = { once: "", day: "every day", week: "every week", month: "every month", year: "every year" };

function Dues({ p, room, title, none }: { p: Private; room: Due["room"]; title: string; none: string }) {
  const { today, finishPrivate } = useHouse();
  const [form, setForm] = useState<Partial<Due> | null>(null);
  const list = p.dues.filter((d) => d.room === room).sort(byDue);
  return (
    <Card title={title}>
      {!list.length && <p className="m">{none}</p>}
      {list.map((d) => {
        const doneToday = d.last === today && d.due > today;
        return (
          <div className="li" key={d.id}>
            <button className="tx" aria-label={`Change: ${d.name}`} onClick={() => setForm(d)}>{d.trial ? `Cancel ${d.name}` : d.name}
              <small>{[d.amount !== null && moneyText(d.amount), doneToday ? `Done today. Next ${rangeText(d.due, d.due)}` : d.trial ? `Charges ${rangeText(d.due, d.due)}` : dueText(d, today), OFTEN[d.repeat]].filter(Boolean).join(" · ")}</small>
            </button>
            {!doneToday && <button aria-label={`${settleLabel(d)}: ${d.name}`} onClick={(e) => finishPrivate((x) => settle(x, d.id, today), e.currentTarget)}>{settleLabel(d)}</button>}
          </div>
        );
      })}
      <div className="r end"><button onClick={() => setForm({})}>{room === "money" ? "Add a bill" : "Add something"}</button></div>
      {form && <DueForm key={form.id ?? "new"} d={{ ...form, room }} close={() => setForm(null)} />}
    </Card>
  );
}

function FunMoney({ p }: { p: Private }) {
  const { today, changePrivate, say } = useHouse();
  const [editing, setEditing] = useState(false);
  const spent = spentThisWeek(p, today);
  const left = p.fun.weekly - spent;
  if (!p.fun.weekly || editing)
    return (
      <Card title="Fun money">
        <form onSubmit={async (e) => {
          const weekly = parseMoney(values(e)("weekly"));
          if (weekly === undefined) return say("Write the amount like 40 or 62.50.");
          if (await changePrivate((x) => ({ ...x, fun: { ...x.fun, weekly: weekly ?? 0 } }), "Saved.")) setEditing(false);
        }}>
          <label>How much a week, guilt-free?<input name="weekly" inputMode="decimal" defaultValue={p.fun.weekly ? (p.fun.weekly / 100).toFixed(2) : ""} /></label>
          <div className="r end"><button>Save</button>{editing && <button type="button" onClick={() => setEditing(false)}>Cancel</button>}</div>
        </form>
      </Card>
    );
  return (
    <Card title="Fun money this week">
      <div className="r"><span className="n">{moneyText(Math.abs(left))}</span><span>{left < 0 ? "over" : "left of"} {moneyText(p.fun.weekly)}</span></div>
      <div className="meter"><i style={{ width: `${Math.max(0, Math.min(100, (left / p.fun.weekly) * 100))}%` }} /></div>
      <form className="spend" onSubmit={async (e) => {
        const get = values(e);
        const form = e.currentTarget;
        const amount = parseMoney(get("amount"));
        if (!amount) return say("Write the amount like 6 or 14.99.");
        const one = { id: crypto.randomUUID(), on: today, amount, what: get("what").trim() };
        if (await changePrivate((x) => ({ ...x, fun: { ...x.fun, spent: [...x.fun.spent, one] } }), "Got it.", true)) form.reset();
      }}>
        <label>Spent<input name="amount" required inputMode="decimal" /></label><label>On what?<input name="what" maxLength={200} /></label><button>Add</button>
      </form>
      <div className="r end"><small>Resets Sunday. No lecture.</small><button onClick={() => setEditing(true)}>Change the amount</button></div>
    </Card>
  );
}

export const Money = ({ p }: { p: Private }) => {
  const subs = p.dues.filter((d) => d.room === "money" && d.repeat === "month" && d.amount !== null);
  return (
    <>
      <div className="g">
        <FunMoney p={p} />
        <Dues p={p} room="money" title="Bills" none="No bills here yet. Add one and it’ll show up on home base three days before it’s due." />
      </div>
      {subs.length > 0 && <p className="m after">{subs.length === 1 ? "1 monthly bill" : `${subs.length} monthly bills`}, {moneyText(subs.reduce((n, d) => n + d.amount!, 0))} a month.</p>}
      <LockSettings p={p} />
    </>
  );
};

export function Health({ p }: { p: Private }) {
  const { desk, today, change, changePrivate } = useHouse();
  const day = p.days[today] ?? {};
  const world = WORLDS[desk.look.world];
  const average = sleepAverage(p, today);
  return (
    <>
      <div className="g">
        <Card title="How’s today feeling?">
          <div className="r seg">
            {world.moods.map((m, i) => (
              <button key={m} aria-pressed={day.mood === i} onClick={async () => {
                if (!(await changePrivate((x) => setDay(x, today, { mood: i })))) return;
                if (i > 1) change((d) => ({ ...d, energy: { level: "low", on: today } }), `Noted. ${roomName(desk.look.world, "home")} is only showing small things now.`);
              }}>{m}</button>
            ))}
          </div>
        </Card>
        <Card title="Water">
          <p className="m">{day.water ?? 0} of 8 glasses</p>
          <div className="cups">
            {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
              <button key={n} aria-pressed={n <= (day.water ?? 0)} aria-label={`${n} glasses`} onClick={() => changePrivate((x) => setDay(x, today, { water: day.water === n ? n - 1 : n }))}>{n}</button>
            ))}
          </div>
        </Card>
        <Card title="Sleep">
          <label>Hours last night<select value={day.sleep ?? ""} onChange={(e) => { const v = e.target.value; changePrivate((x) => setDay(x, today, { sleep: v === "" ? undefined : Number(v) })); }}>
            <option value="">Not sure</option>{Array.from({ length: 29 }, (_, i) => i / 2).map((h) => <option key={h} value={h}>{h}</option>)}
          </select></label>
          {average !== null && <p className="m gap">About {average} hours a night this week.</p>}
        </Card>
      </div>
      <Dues p={p} room="health" title="Taking care of me" none="Meds, refills, appointments. Add one and it’ll show up on home base when it’s time." />
      <LockSettings p={p} />
    </>
  );
}
