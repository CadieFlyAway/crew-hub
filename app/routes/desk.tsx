import { useEffect, useRef } from "react";
import { Form, Link, useActionData, useNavigation } from "react-router";
import { and, eq } from "drizzle-orm";
import { actorContext, cloudflareContext } from "~/context";
import * as schema from "~/db/schema";
import { db, runBatch } from "~/lib/data.server";
import { agoText, guessPerson, remindDate, splitDump } from "~/lib/desk";
import { loadDesk } from "~/lib/desk.server";
import { done, refuse, str } from "~/lib/forms.server";
import { addDays, rangeText } from "~/lib/hours";
import { assertSameOrigin } from "~/lib/http.server";
import { canUseDesk } from "~/lib/permissions";
import type { Route } from "./+types/desk";

export const meta: Route.MetaFunction = () => [{ title: "My Desk · Crew Hub" }];

export async function loader({ context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  if (!canUseDesk(a)) throw new Response("Not found", { status: 404 });
  const { env } = context.get(cloudflareContext);
  const { today, units, people, notes, items, focus } = await loadDesk(db(env), a);
  // An item that has cleared since it was started has nothing to come back to.
  const current = focus ? items.find((i) => i.key === focus.key) : undefined;
  const inbox = notes.filter((n) => n.status === "inbox");
  const about = (n: (typeof notes)[number]) =>
    [people.find((p) => p.id === n.personId)?.name, units.find((u) => u.id === n.unitId)?.short].filter(Boolean).join(" · ");
  const waiting = notes.filter((n) => n.status === "todo" && (!n.remindOn || n.remindOn > today));
  return {
    demo: env.DEMO_MODE === "1",
    today,
    current: current && focus ? { ...current, note: focus.note, since: agoText(focus.updatedAt, Date.now()) } : null,
    next: current ? null : (items[0] ?? null),
    rest: items.filter((i) => i !== (current ?? items[0])),
    sort: inbox.length ? { id: inbox[0].id, text: inbox[0].text, guess: guessPerson(inbox[0].text, people) ?? "", left: inbox.length } : null,
    people: people.map((p) => ({ id: p.id, name: p.name })),
    units: units.map((u) => ({ id: u.id, name: u.short })),
    later: waiting
      .filter((n) => n.remindOn)
      .sort((x, y) => x.remindOn!.localeCompare(y.remindOn!))
      .map((n) => ({ id: n.id, text: n.text, about: about(n), when: rangeText(n.remindOn!, n.remindOn!) })),
    someday: waiting.filter((n) => !n.remindOn).map((n) => ({ id: n.id, text: n.text, about: about(n), when: "" })),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  assertSameOrigin(request);
  const a = context.get(actorContext);
  if (!canUseDesk(a)) return refuse("Staff only.", 403);
  const { env } = context.get(cloudflareContext);
  const d = db(env);
  const f = await request.formData();
  const intent = str(f, "intent");

  // Notes are private, so nothing here goes in the audit log, which can't be erased.
  if (intent === "dump") {
    const r = splitDump(String(f.get("text") ?? ""));
    if (!r.ok) return refuse(r.reason);
    const at = Date.now();
    await runBatch(d, r.lines.map((text, i) =>
      d.insert(schema.deskNotes).values({ id: crypto.randomUUID(), ownerId: a.id, text, createdAt: at + i })));
    return done(r.lines.length === 1 ? "Got it. It’s out of your head." : `Got all ${r.lines.length}. They’re out of your head.`);
  }

  const desk = await loadDesk(d, a);
  const mine = (id: string) => and(eq(schema.deskNotes.id, id), eq(schema.deskNotes.ownerId, a.id));
  const clearFocus = d.delete(schema.deskFocus).where(eq(schema.deskFocus.ownerId, a.id));

  if (intent === "sort" || intent === "deleteNote" || intent === "bringBack") {
    const note = desk.notes.find((n) => n.id === str(f, "id"));
    if (!note) return refuse("That note is gone.", 404);
    if (intent === "deleteNote") {
      await d.delete(schema.deskNotes).where(mine(note.id));
      return done("Deleted.");
    }
    if (intent === "bringBack") {
      await d.update(schema.deskNotes).set({ status: "todo", remindOn: desk.today }).where(mine(note.id));
      return done("It’s in Next up.");
    }
    const personId = str(f, "personId") || null;
    const unitId = str(f, "unitId") || null;
    if (personId && !desk.people.some((p) => p.id === personId)) return refuse("Choose someone from the list.");
    if (unitId && !desk.units.some((u) => u.id === unitId)) return refuse("Choose a unit from the list.");
    const remindOn = remindDate(str(f, "when"), str(f, "date", 10), desk.today);
    if (remindOn === undefined) return refuse("Pick a date from today on.");
    await d.update(schema.deskNotes).set({ status: "todo", personId, unitId, remindOn }).where(mine(note.id));
    return done(
      !remindOn ? "Saved in Someday." : remindOn === desk.today ? "It’s in Next up." : `It’ll come back ${rangeText(remindOn, remindOn)}.`,
    );
  }

  if (intent === "stop") {
    await clearFocus;
    return done("Put down.");
  }

  if (intent === "start" || intent === "bookmark" || intent === "later" || intent === "clear") {
    const item = desk.items.find((i) => i.key === str(f, "key"));
    if (!item) return refuse("That one’s already taken care of.");
    if (intent === "start" || intent === "bookmark") {
      const set = { key: item.key, note: intent === "bookmark" ? str(f, "note", 300) : "", updatedAt: Date.now() };
      await d.insert(schema.deskFocus).values({ ownerId: a.id, ...set })
        .onConflictDoUpdate({ target: schema.deskFocus.ownerId, set });
      return done(intent === "start" ? "Started." : "Saved. It’ll be here when you get back.");
    }
    if (intent === "clear" && !item.clear) return refuse("This one clears by itself when the work is done.");
    const until = intent === "later" ? addDays(desk.today, 1) : item.clear!.until;
    const noteId = item.key.startsWith("note:") ? item.key.slice(5) : null;
    const write = noteId
      ? until
        ? d.update(schema.deskNotes).set({ remindOn: until }).where(mine(noteId))
        : d.delete(schema.deskNotes).where(mine(noteId))
      : d.insert(schema.deskSnoozes).values({ ownerId: a.id, key: item.key, until: until! })
          .onConflictDoUpdate({ target: [schema.deskSnoozes.ownerId, schema.deskSnoozes.key], set: { until: until! } });
    await runBatch(d, desk.focus?.key === item.key ? [write, clearFocus] : [write]);
    return done(intent === "later" ? "Tomorrow, then." : "Nice. That’s off your plate.");
  }

  return refuse("Unknown action.");
}

type Item = Route.ComponentProps["loaderData"]["rest"][number];

function ItemButtons({ item, busy, start }: { item: Item; busy: boolean; start: boolean }) {
  return (
    <Form method="post" className="inline">
      <input type="hidden" name="key" value={item.key} />
      {start && <button type="submit" className="big" name="intent" value="start" disabled={busy}>Start this</button>}
      {item.clear && <button type="submit" className={start ? "ghost" : "big"} name="intent" value="clear" disabled={busy}>{item.clear.label}</button>}
      <button type="submit" className="ghost" name="intent" value="later" disabled={busy}>Not today</button>
      {!start && <button type="submit" className="ghost" name="intent" value="stop" disabled={busy}>Put it down</button>}
    </Form>
  );
}

export default function Desk({ loaderData: d }: Route.ComponentProps) {
  const r = useActionData<typeof action>();
  const nav = useNavigation();
  const busy = nav.state !== "idle";
  // Empty the brain dump only once it's saved, so a refusal never loses what was typed.
  const dump = useRef<HTMLFormElement>(null);
  const sent = useRef(false);
  useEffect(() => {
    if (nav.state === "submitting") sent.current = nav.formData?.get("intent") === "dump";
    else if (nav.state === "idle" && sent.current) {
      sent.current = false;
      if (r?.ok) dump.current?.reset();
    }
  }, [nav.state, nav.formData, r]);

  return (
    <>
      <div className="hero">
        <h1>My Desk</h1>
        <p>{d.demo ? "This is the shared demo, so other visitors can see what you type here." : "Only you see your notes here."}</p>
      </div>
      <p className={r ? `notice${r.ok ? " ok" : ""}` : "sr"} role="status">{r ? (r.ok ? r.message : r.reason) : ""}</p>

      {d.current ? (
        <section className="card next" aria-labelledby="now">
          <p className="muted">Where was I? You started this {d.current.since}.</p>
          <h2 id="now">{d.current.title}</h2>
          <p className="muted">{d.current.why}</p>
          {d.current.link && <p><Link to={d.current.link.to}>{d.current.link.label}</Link></p>}
          <Form method="post" className="inline" key={d.current.key + d.current.note}>
            <input type="hidden" name="intent" value="bookmark" />
            <input type="hidden" name="key" value={d.current.key} />
            <label className="grow">Got pulled away? Leave yourself the next step
              <input name="note" maxLength={300} defaultValue={d.current.note} placeholder="Waiting on a price, then email Maya" />
            </label>
            <button type="submit" className="ghost" disabled={busy}>Save my place</button>
          </Form>
          <ItemButtons item={d.current} busy={busy} start={false} />
        </section>
      ) : d.next ? (
        <section className="card next" aria-labelledby="now">
          <p className="muted">Next up</p>
          <h2 id="now">{d.next.title}</h2>
          <p className="muted">{d.next.why}</p>
          {d.next.link && <p><Link to={d.next.link.to}>{d.next.link.label}</Link></p>}
          <ItemButtons item={d.next} busy={busy} start />
        </section>
      ) : (
        <section className="card next">
          <h2>Nothing needs you right now</h2>
          <p className="muted">Go outside. Anything you’ve put off will come back on its own.</p>
        </section>
      )}

      {d.rest.length > 0 && (
        <details className="card">
          <summary>Show what’s after that ({d.rest.length})</summary>
          {d.rest.map((i) => (
            <div className="row" key={i.key}>
              <span className="grow">{i.title}<br /><span className="small muted">{i.why}</span></span>
              <Form method="post">
                <input type="hidden" name="key" value={i.key} />
                <button type="submit" className="ghost" name="intent" value="start" disabled={busy} aria-label={`Start: ${i.title}`}>Do this instead</button>
              </Form>
            </div>
          ))}
        </details>
      )}

      <section className="card">
        <h2>Brain dump</h2>
        <Form method="post" className="stack" ref={dump}>
          <input type="hidden" name="intent" value="dump" />
          <label>Get it out of your head, one thing per line
            <textarea name="text" rows={4} required placeholder={"Theo needs gloves\nmove Thursday’s shift\nemail about budget"} />
          </label>
          <div><button type="submit" disabled={busy}>Save</button></div>
        </Form>
      </section>

      {d.sort && (
        <section className="card" aria-labelledby="sort">
          <h2 id="sort">Sort it{d.sort.left > 1 ? ` (${d.sort.left} to go)` : ""}</h2>
          <p className="quote">{d.sort.text}</p>
          <Form method="post" className="stack" key={d.sort.id}>
            <input type="hidden" name="intent" value="sort" />
            <input type="hidden" name="id" value={d.sort.id} />
            <div className="inline">
              <label>About someone?
                <select name="personId" defaultValue={d.sort.guess}>
                  <option value="">Nobody</option>
                  {d.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label>About a unit?
                <select name="unitId" defaultValue="">
                  <option value="">No unit</option>
                  {d.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </label>
            </div>
            <strong className="small" id="when">When should it come back?</strong>
            <div className="inline" role="group" aria-labelledby="when">
              <button type="submit" name="when" value="today" disabled={busy}>Today</button>
              <button type="submit" name="when" value="tomorrow" disabled={busy}>Tomorrow</button>
              <button type="submit" name="when" value="week" disabled={busy}>Next week</button>
              <button type="submit" className="ghost" name="when" value="someday" disabled={busy}>Someday</button>
            </div>
            <div className="inline">
              <label>Or a date<input type="date" name="date" min={d.today} /></label>
              <button type="submit" className="ghost" name="when" value="date" disabled={busy}>Use that date</button>
            </div>
          </Form>
          <Form method="post" className="after">
            <input type="hidden" name="id" value={d.sort.id} />
            <button type="submit" className="ghost" name="intent" value="deleteNote" disabled={busy}>Never mind, delete it</button>
          </Form>
        </section>
      )}

      {[{ title: "Coming back later", notes: d.later }, { title: "Someday", notes: d.someday }].map((g) => g.notes.length > 0 && (
        <details className="card" key={g.title}>
          <summary>{g.title} ({g.notes.length})</summary>
          {g.notes.map((n) => (
            <div className="row" key={n.id}>
              <span className="grow">{n.text}<br /><span className="small muted">{[n.when, n.about].filter(Boolean).join(" · ")}</span></span>
              <Form method="post" className="inline">
                <input type="hidden" name="id" value={n.id} />
                <button type="submit" className="ghost" name="intent" value="bringBack" disabled={busy} aria-label={`Do now: ${n.text}`}>Do now</button>
                <button type="submit" className="ghost" name="intent" value="deleteNote" disabled={busy} aria-label={`Delete: ${n.text}`}>Delete</button>
              </Form>
            </div>
          ))}
        </details>
      ))}
    </>
  );
}
