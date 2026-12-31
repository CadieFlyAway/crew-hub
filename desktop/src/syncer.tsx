/** Setting up sync, and seeing how it's going. */
import { useEffect, useRef, useState } from "react";
import { agoText } from "../../app/lib/desk";
import { useHouse } from "./parts";
import { Behind, Secret, useStep } from "./vault";

type Picked = { folder: string; found: "empty" | "mine" | "others" | "unreadable" };

export function SyncWindow({ close }: { close(): void }) {
  const { sync } = useHouse();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => box.current?.showModal(), []);
  return (
    <dialog ref={box} className="importer" onClose={close} aria-labelledby="sync-title">
      <h2 id="sync-title">{sync.on ? "Sync is on" : "Sync your computers"}</h2>
      {sync.on ? <On /> : <Off />}
      <div className="r end"><button onClick={() => box.current?.close()}>Close</button></div>
    </dialog>
  );
}

function Off() {
  const { vault } = useHouse();
  const [picked, setPicked] = useState<Picked | null>(null);
  const { busy, run, trouble } = useStep();
  const pick = () => run(async () => { const p = await window.desk.sync.pick(); if (p) setPicked(p); });
  return (
    <>
      <p>Keeps The Athenaeum the same on every computer you use, through a folder in your own OneDrive, Google Drive, Dropbox or iCloud Drive. It’s a backup, too.</p>
      <p className="m gap">Everything in that folder is encrypted, tasks and calendars included. Your cloud company can’t read it.</p>
      {/* A computer with a lock opens it first, so the app can tell whether the folder is already yours. */}
      {vault === "locked" || vault === "damaged" ? <Behind>{() => null}</Behind> : (
        <>
          <div className="r end"><button className={picked ? "" : "go"} disabled={busy} onClick={pick}>{picked ? "Pick a different folder" : "Pick a folder"}</button>{!picked && <small>Choose one inside your cloud drive.</small>}</div>
          {trouble}
          {picked && <p className="gap where">{picked.folder}</p>}
          {picked?.found === "unreadable" && <p className="problem" role="alert">That folder can’t be opened. Try a different one.</p>}
          {picked?.found === "others" && <Join />}
          {(picked?.found === "empty" || picked?.found === "mine") && <Behind>{() => <Start found={picked.found as "empty" | "mine"} />}</Behind>}
        </>
      )}
    </>
  );
}

function Start({ found }: { found: "empty" | "mine" }) {
  const { startSync } = useHouse();
  const { busy, run, trouble } = useStep();
  return (
    <>
      <p className="gap">{found === "empty" ? "This will be the first computer in this folder." : "This folder already goes with your lock."}</p>
      {trouble}
      <div className="r end"><button className="go" disabled={busy} onClick={() => run(() => startSync(found === "empty"))}>{busy ? "Starting…" : "Turn on sync"}</button></div>
    </>
  );
}

function Join() {
  const { joinSync, vault } = useHouse();
  const { busy, run, setProblem, trouble } = useStep();
  return (
    <form className="gap" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const get = (k: string) => String(f.get(k) ?? "");
      if (get("a") !== get("b")) return setProblem("Those two passcodes don’t match. Try again.");
      run(() => joinSync(get("code"), get("a")));
    }}>
      <p>Another computer already syncs here. Type the <b>recovery code</b> from that one, then pick a passcode for this one. It can be the same passcode.</p>
      <p className="m gap">Can’t find the code? On the other computer, open the money or health room and choose Make a new recovery code.</p>
      {vault === "open" && <p className="gap">What’s on this computer is kept and combined with the rest. This computer’s old passcode and recovery code stop working.</p>}
      <label className="gap">Recovery code<input name="code" required autoComplete="off" spellCheck={false} maxLength={60} /></label>
      <div className="pair"><Secret label="Passcode for this computer" name="a" /><Secret label="Same one again" name="b" /></div>
      {trouble}
      <div className="r end"><button className="go" disabled={busy}>{busy ? "Joining…" : "Join"}</button></div>
    </form>
  );
}

function On() {
  const { sync, now, syncNow, stopSync, vault } = useHouse();
  const { busy, run } = useStep();
  const ago = (at: number) => agoText(at, Math.max(at, now.getTime()));
  return (
    <>
      {sync.problem && <p className="problem" role="alert">{sync.problem}</p>}
      <p>{sync.at ? `Last sent ${ago(sync.at)}.` : "Nothing sent yet since the app opened."}{vault === "locked" && " Changes to money, health and your journal from other computers come in when you unlock."}</p>
      <p className="gap where">{sync.folder}</p>
      <h3 className="gap">Other computers</h3>
      {sync.computers.length ? sync.computers.map((c) => <div className="li" key={c.id}><span className="tx">{c.name}</span><span className="m">Sent {ago(c.at)}</span></div>) : <p className="m">None yet.</p>}
      <details>
        <summary>Add a computer</summary>
        <ol className="steps">
          <li>Sign in to the same cloud drive on that computer, and let it finish downloading.</li>
          <li>Install The Athenaeum there and press Sync.</li>
          <li>Pick this same folder, then type your recovery code.</li>
        </ol>
      </details>
      <div className="r end">
        <button className="go" disabled={busy} onClick={() => run(syncNow)}>{busy ? "Syncing…" : "Sync now"}</button>
        <button onClick={stopSync}>Turn off on this computer</button>
      </div>
      <p className="m gap">Turning it off keeps everything on this computer, and leaves the folder alone.</p>
    </>
  );
}
