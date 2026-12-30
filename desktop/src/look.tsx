/** Dressing the app: colors, scenery, sparkles, and the panel that changes them. */
import { useMemo } from "react";
import type { Look } from "./state";
import { drawScene, type Scene } from "./worlds/art";
import { ROOMS, type RoomId, roomName, WORLD_IDS, WORLDS, type WorldId } from "./worlds/worlds";

/** Fixed drawings only. Never pass anything the user typed. */
export const Drawing = ({ svg, className }: { svg: string; className?: string }) => {
  const html = useMemo(() => ({ __html: svg }), [svg]);
  return <span className={`drawing ${className ?? ""}`} dangerouslySetInnerHTML={html} />;
};

const brightness = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function paint(look: Look, low: boolean, menuOpen: boolean) {
  const w = WORLDS[look.world];
  const mode = look.mode === "own" ? w.own : look.mode;
  const css = document.body.style;
  const set = (name: string, value: string) => css.setProperty(`--${name}`, value);
  const [bg, panel, ink, acc, on, side, st] = w[mode].split(" ");
  Object.entries({
    bg, panel, ink, acc, on, side, st,
    mute: "color-mix(in srgb,var(--ink) 76%,var(--panel))",
    line: "color-mix(in srgb,var(--ink) 20%,var(--panel))",
    soft: "color-mix(in srgb,var(--ink) 10%,var(--panel))",
    sm: "color-mix(in srgb,var(--st) 86%,var(--side))",
    c1: look.main, c2: look.accent,
    o1: brightness(look.main) > 0.18 ? "#10151f" : "#ffffff",
    o2: brightness(look.accent) > 0.18 ? "#10151f" : "#ffffff",
  }).forEach(([k, v]) => set(k, v));
  css.colorScheme = mode;
  document.body.className = [look.world, (look.calm || low) && "calm", low && "low", menuOpen && "open"].filter(Boolean).join(" ");
}

export function sceneFor(look: Look, now: Date, done: number, left: number): Scene {
  const h = now.getHours();
  const hour = look.time === "clock" ? (h < 5 || h >= 21 ? 3 : h < 11 ? 0 : h < 17 ? 1 : 2) : Number(look.time);
  return { hour, weather: look.weather, lights: look.lights, done, left };
}

export const greeting = (now: Date) => {
  const h = now.getHours();
  return h < 4 ? "Still up?" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export function Scenery({ world, scene }: { world: WorldId; scene: Scene }) {
  const svg = `<svg viewBox="0 0 1200 400" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">${drawScene(world, scene)}</svg>`;
  return <Drawing svg={svg} className="scenery" />;
}

let audio: AudioContext | undefined;
/** Sparks and an optional chime for a finished task. */
export function celebrate(look: Look, quiet: boolean, at: DOMRect) {
  const { spark: [shape, color], chime } = WORLDS[look.world];
  if (!quiet && !matchMedia("(prefers-reduced-motion: reduce)").matches)
    for (let i = 0; i < 14; i++) {
      const el = document.createElement("i");
      el.className = "fx";
      el.style.left = `${at.x + at.width / 2 - 13}px`;
      el.style.top = `${at.y + at.height / 2 - 13}px`;
      const far = 70 + (i % 3) * 34;
      el.style.setProperty("--x", `${Math.cos(i * 0.449) * far}px`);
      el.style.setProperty("--y", `${Math.sin(i * 0.449) * far}px`);
      el.style.setProperty("--q", `${i * 50}deg`);
      el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${shape}" fill="${color}"/></svg>`;
      document.body.append(el);
      setTimeout(() => el.remove(), 1200);
    }
  if (!look.sound) return;
  audio ??= new AudioContext();
  chime.forEach((f, i) => {
    const o = audio!.createOscillator();
    const g = audio!.createGain();
    const t = audio!.currentTime + i * 0.11;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g).connect(audio!.destination);
    o.start(t);
    o.stop(t + 0.55);
  });
}

type Set = (change: Partial<Look>) => void;

function Pick<K extends "time" | "weather" | "mode">({ label, k, look, set, options }: { label: string; k: K; look: Look; set: Set; options: [Look[K], string][] }) {
  return (
    <label>{label}
      <select value={look[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<Look>)}>
        {options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </label>
  );
}

export function Strip({ look, set, low, open, setOpen, wake, lock }: { look: Look; set: Set; low: boolean; open: boolean; setOpen(o: boolean): void; wake(): void; lock?(): void }) {
  const calm = look.calm || low;
  return (
    <div className="themes" role="group" aria-label="Look and feel">
      <button className="go" aria-expanded={open} onClick={() => setOpen(!open)}>Change world</button>
      {lock && <button aria-label="Lock private rooms" onClick={lock}>Lock</button>}
      <Pick label="Time" k="time" look={look} set={set} options={[["clock", "Match my clock"], ["0", "Sunrise"], ["1", "Afternoon"], ["2", "Sunset"], ["3", "Night"]]} />
      <Pick label="Weather" k="weather" look={look} set={set} options={[["clear", "Clear"], ["rain", "Rain"], ["snow", "Snow"], ["fog", "Fog"], ["storm", "Thunderstorm"]]} />
      <Pick label="Mode" k="mode" look={look} set={set} options={[["own", "This world’s own"], ["light", "Light"], ["dark", "Dark"]]} />
      <button aria-pressed={calm} onClick={() => (low ? wake() : set({ calm: !look.calm }))}>Calm: {calm ? "on" : "off"}</button>
    </div>
  );
}

export function Studio({ look, set, scene, close }: { look: Look; set: Set; scene: Scene; close(): void }) {
  const toggle = (k: "lights" | "sound" | "card", label: string) => (
    <button aria-pressed={look[k]} onClick={() => set({ [k]: !look[k] })}>{label}: {look[k] ? "on" : "off"}</button>
  );
  const flip = (id: RoomId) => set({ hidden: look.hidden.includes(id) ? look.hidden.filter((x) => x !== id) : [...look.hidden, id] });
  return (
    <section id="studio" aria-label="Look and feel">
      <h2>Worlds</h2>
      <div className="worlds">
        {WORLD_IDS.map((id) => (
          <button key={id} aria-pressed={look.world === id} onClick={() => set({ world: id })}>
            <Drawing svg={`<svg viewBox="660 90 540 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${drawScene(id, { ...scene, lights: false })}</svg>`} />
            <span>{WORLDS[id].name}<small>{WORLDS[id].about}</small></span>
          </button>
        ))}
      </div>
      {look.world === "game" && (
        <>
          <h2>School colors</h2>
          <div className="r">
            <label className="r">Main <input type="color" value={look.main} onChange={(e) => set({ main: e.target.value })} /></label>
            <label className="r">Accent <input type="color" value={look.accent} onChange={(e) => set({ accent: e.target.value })} /></label>
          </div>
        </>
      )}
      <h2>Comfort</h2>
      <div className="r seg">{toggle("lights", "String lights")}{toggle("card", "Daily tarot card")}{toggle("sound", "Sound when I finish something")}</div>
      <h2>Rooms in the menu</h2>
      <div className="r seg">
        {ROOMS.slice(1).map((r) => (
          <button key={r.id} aria-pressed={!look.hidden.includes(r.id)} onClick={() => flip(r.id)}>{roomName(look.world, r.id)}</button>
        ))}
      </div>
      <div className="r end"><button className="go" onClick={close}>Close</button></div>
    </section>
  );
}
