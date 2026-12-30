import { Form, NavLink, Outlet, redirect } from "react-router";
import { actorContext, cloudflareContext } from "~/context";
import { getActor } from "~/lib/auth/session.server";
import { db } from "~/lib/data.server";
import { isCrew } from "~/lib/hours";
import { canManagePeople, canUseDesk, isStaff, ROLE_LABEL, roleOf } from "~/lib/permissions";
import type { Unit } from "~/lib/types";
import * as schema from "~/db/schema";
import type { Route } from "./+types/layout";

/** Every page inside this layout requires a signed-in, active person. */
export const middleware: Route.MiddlewareFunction[] = [
  async ({ request, context }, next) => {
    const { env } = context.get(cloudflareContext);
    const actor = await getActor(env, request);
    if (!actor) throw redirect("/login");
    context.set(actorContext, actor);
    return next();
  },
];

export async function loader({ context }: Route.LoaderArgs) {
  const a = context.get(actorContext);
  const { env } = context.get(cloudflareContext);
  const units = (await db(env).select().from(schema.units).all()) as Unit[];
  return {
    demo: env.DEMO_MODE === "1",
    name: a.name,
    role: ROLE_LABEL[roleOf(a, units)],
    nav: [
      { to: "/", label: "Home" },
      ...(a.coachTeam && !a.staffRole && !a.memberships.length ? [] : [{ to: "/units", label: "Units" }]),
      ...(isCrew(a) || isStaff(a)
        ? [
            { to: "/hours", label: "Hours" },
            { to: "/outcomes", label: "Outcomes" },
          ]
        : []),
      ...(canManagePeople(a) ? [{ to: "/people", label: "People" }] : []),
      ...(canUseDesk(a) ? [{ to: "/desk", label: "The Athenaeum" }] : []),
    ],
  };
}

export default function AppLayout({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <header>
        <div className="top">
          <a className="logo" href="/">
            <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
              <rect width="34" height="34" rx="9" fill="#ff5a36" />
              <circle cx="17" cy="18" r="9" fill="none" stroke="#fff" strokeWidth="3" />
              <path d="M17 18V13M14 6h6" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
            </svg>
            Crew Hub
          </a>
          <div className="me">
            {loaderData.name} · {loaderData.role}{" "}
            <Form method="post" action="/logout" style={{ display: "inline" }}>
              <button type="submit">Sign out</button>
            </Form>
          </div>
        </div>
        <nav aria-label="Sections">
          {loaderData.nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === "/"}>
              {n.label}
            </NavLink>
          ))}
        </nav>
      </header>
      {loaderData.demo && (
        <div className="demo-bar" role="note">
          <span>Demo with made-up people. Changes reset every night.</span>
          <Form method="post" action="/logout" style={{ display: "inline" }}>
            <button type="submit" className="link">Switch role</button>
          </Form>
          <Form method="post" action="/demo" style={{ display: "inline" }}>
            <input type="hidden" name="intent" value="reset" />
            <button type="submit" className="link">Reset demo</button>
          </Form>
        </div>
      )}
      <main>
        <Outlet />
      </main>
    </>
  );
}
