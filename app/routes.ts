import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  route("login", "routes/login.tsx"),
  route("auth/google", "routes/auth.google.ts"),
  route("auth/google/callback", "routes/auth.google.callback.ts"),
  route("auth/dev", "routes/auth.dev.ts"),
  route("demo", "routes/demo.ts"),
  route("api/desk", "routes/api.desk.ts"),
  route("logout", "routes/logout.ts"),
  // Everything inside this layout requires sign-in.
  layout("routes/layout.tsx", [
    index("routes/home.tsx"),
    route("desk", "routes/desk.tsx"),
    route("units", "routes/units.tsx"),
    route("hours", "routes/hours.tsx"),
    route("outcomes", "routes/outcomes.tsx"),
    route("people", "routes/people.tsx"),
    route("people/:id", "routes/person.tsx"),
  ]),
] satisfies RouteConfig;
