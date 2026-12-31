# Crew Hub

The crew platform for Sports Information and Communications: people, units, tiers and seats, work hours, and learning outcomes, with Google sign-in. Requests (tickets), training and shifts come in later steps.

It runs on Cloudflare Workers with a D1 (SQLite) database. Pages are React Router routes, one file per page, so no single page carries all the work.

The first click-through design is in [`prototype/index.html`](prototype/index.html). It runs entirely in the browser and stores nothing on a server.

## How it's organized

| Unit | Seats |
|---|---|
| Statistics & Information | Lead, 1 Assistant Lead seat |
| Marketing & Gameday Experience | Lead, 1 Assistant Lead seat |
| Design & Still Creatives | Lead, 1 Assistant Lead seat (staff can make it 2) |
| Video & Motion Creatives | Lead, 1 Assistant Lead seat (staff can make it 2) |
| Broadcast | Lead, 2 Assistant Lead seats: Production and On-air |
| The Order of the Hoot | No student leads. Grand Owl (the Director), then Wing, Talon and Fledgling. Invite only. |

- **One shared crew pool.** Each person has a tier in each unit: Apprentice, Member, Assistant Lead or Lead.
- **One Lead per unit.** The database enforces it.
- **Make Lead.** It promotes an Assistant Lead. The previous Lead moves into their seat.
- **The Order of the Hoot** is visible only to the Director and its members, never to the Assistant Director. Order ranks never raise anyone's role elsewhere.

## Work hours and learning outcomes

These follow the college's Work Program.

- **Hours.** Every crew member owes 150 hours a semester. Juniors and seniors can take 180 or 240. Staff set each person's class year and target on their page.
- **Logging and approval.** Crew log their hours on **Hours**. Entries count once approved, by staff or by the Lead of the unit the work was for. Nobody approves their own hours, and hours for the Order are approved by the Director only.
- **Pace.** Hours shows each person's pace against their target: *on pace*, *behind* (more than a week's worth short), or *target met*. The expected hours grow evenly across the semester's working days.
- **Academic calendar.** Semesters through Spring 2028 come preloaded from the college's academic calendar, running from the first day of classes to the "Last Day of Semester and Work."
  - Fall Break, Spring Break and college-closed days pause pace, so nobody falls behind over a break.
  - Homecoming, Work Day, the Winter Showcase and the Spring Capstone Carnival show as dates, and the last two are marked attendance required.
  - Staff add later semesters, snow days and other dates on **Hours**.
  - The dashboard lists what's coming up in the next four weeks, and between semesters it says when work starts again.
- **Learning outcomes.** **Outcomes** lists the college's five Common Learning Outcomes in its own words, plus each unit's goals. Evaluations and training will be built on these.
- **Class year.** Crew Hub shows each person's class year with the college's focus for it: the basics, exercising skills, becoming a crew leader, training new crew members.

## The Athenaeum, the desktop app

A Mac and Windows app that holds a whole life, one thing at a time, and connects to Crew Hub for the Director and Assistant Director. It lives in [`desktop/`](desktop/) and used to be called My Desk; notes and the Crew Hub connection from My Desk carry over.

- **Home base.** The single most pressing item: your own tasks that are due, hours to approve, dates coming up, crew who are behind, and units without a Lead. **Not today** brings it back tomorrow. Start an item and it stays put, with a place to leave yourself the next step.
- **How much have you got in you?** Five minutes, low battery or locked in: it only offers what fits. Low battery also quiets the art and puts most rooms away. It resets the next day.
- **Rooms.** Today, the next seven days, the month, work and Crew Hub, home and family, goals, and ideas (sorting, a daily tarot card, a journal). They share one task list.
- **Private rooms.** Money (bills, free trials, fun money) and health (mood, water, sleep, meds, appointments) open with a passcode, and so does the journal once a lock is set up. They lock again after a quiet spell, or when the computer locks or sleeps.
- **Bring things in.** Pick, drop or paste a file, check what was found, then add it. Reads calendars (`.ics`), to-dos (Todoist, TickTick, Google Tasks, any spreadsheet or list), journals (text, Markdown, Word, Day One), bills and bank history (CSV, Excel), and zips of those. Files are read on your computer. Bank history isn't kept: the app picks out repeating bills and this week's spending, and saves only what you tick.
- **Calendar links.** Paste a calendar's private `.ics` link and the app checks it every half hour while it's running. If a check fails, it keeps showing the last copy.
- **Sync.** Optional. Pick a folder in your own cloud drive and every computer with The Athenaeum stays the same. It never goes through Crew Hub.
- **Brain dump.** Ctrl+Shift+Space (⌘ Shift Space on a Mac) opens it from any app. Type one thing per line, then sort them one at a time.
- **Worlds.** Seven looks that rename and redraw the same rooms, with time of day, weather, light and dark, and Calm. Colors and names are in `desktop/src/worlds/worlds.ts`, scenes in `art.ts`.
- **Closing the window** leaves it running, so the shortcut keeps working. Quit from its tray or menu bar icon.

**Connecting.** In the work room, press Connect and enter Crew Hub's address. Crew Hub opens in your browser, shows the same code as the app, and asks you to approve that computer. The app can then read crew items but never change anything. Remove a computer any time on Crew Hub's **The Athenaeum** page.

**What's stored where.** Everything you write stays on your computer, plus an encrypted copy in your cloud folder if you turn on sync. It never goes to Crew Hub. Money, health and the journal are in `vault.json`, encrypted with AES-256-GCM. Its key is wrapped by your passcode (scrypt) and sealed by the computer's own encryption, and wrapped a second time by a recovery code that works on any computer. Lose both and nobody can open it. Outside the vault the app keeps only the next date something private is due. Tasks, goals, groceries and imported calendars are in `desk.json`, not encrypted, and so is the journal until you set up the lock. The latest crew names and items are saved there too, until you disconnect. The connection key is encrypted by your computer's keychain; Crew Hub stores only a hash of it.

**How sync works.** Each computer writes one encrypted file of its own to the folder and reads the others, so a cloud drive never has two versions of a file to argue over. Tasks and calendars use a key derived from the vault's; the private rooms use the vault key, so they only combine while unlocked. A new computer joins with the recovery code. Changes merge item by item (`desktop/src/sync.ts`): an edit made after seeing another wins, an edit beats a delete it didn't know about, and two versions of a journal page are both kept. File names, sizes and times are visible to the cloud company; the contents aren't. On each computer the sync key and calendar links are encrypted by its keychain, in `sync.json` and `links.json`.

To run it from source, start Crew Hub first, then:

```sh
cd desktop
npm install
npm start
```

Imports use [ical.js](https://github.com/kewisch/ical.js) (MPL-2.0) and [fflate](https://github.com/101arrowz/fflate) (MIT).

GitHub builds the installers: on **Actions**, open the latest **The Athenaeum** run and download the one for your computer. They aren't signed by a registered developer, so the first launch needs an extra confirmation from macOS or Windows.

## Who can do what

| | Director | Asst. Director | Lead | Asst. Lead | Crew | Coach |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| See units | ✓ | ✓ (not the Order) | ✓ | ✓ | ✓ | |
| Add people, deactivate crew | ✓ | ✓ | | | | |
| Add an Assistant Director | ✓ | | | | | |
| Move people up to Member | ✓ | ✓ | own unit | | | |
| Assistant Lead changes, Make Lead, seats | ✓ | ✓ | | | | |
| Connect The Athenaeum | ✓ | ✓ | | | | |
| Log own hours | | | ✓ | ✓ | ✓ | |
| Approve hours | ✓ | ✓ (not the Order) | own unit | | | |
| Set class year and hours target, semester and calendar dates | ✓ | ✓ | | | | |
| Edit unit goals | ✓ | ✓ | own unit | | | |
| Edit the Common Learning Outcomes | ✓ | | | | | |
| Anything in the Order | ✓ | | | | | |

The rules live in `app/lib/permissions.ts`, `app/lib/units.ts` and `app/lib/hours.ts`. They are tested in `tests/`. Every server action checks them again, so hiding a button is never the only protection. Every change is written to an audit log that cannot be edited or deleted.

## Project layout

```
cloudflare.config.ts   Worker settings: database, domain, Director's email, secrets
workers/app.ts         Worker entry; hands requests to React Router
app/
  routes.ts            URL → page file
  routes/              one file per page (login, layout, home, units, people, person, auth)
  lib/permissions.ts   who can do what
  lib/units.ts         tier, Lead and seat rules
  lib/hours.ts         hour targets, logging, approval, pace and outcome rules
  lib/desk.ts          what's next, brain dump and reminder rules, shared with the desktop app
  lib/auth/            Google sign-in and sessions
  db/schema.ts         database tables
drizzle/               database migrations
scripts/               a D1 helper
app/lib/demo.server.ts the demo's made-up data and reset
tests/                 rule tests (npm test)
desktop/               The Athenaeum, the desktop app
prototype/             the original single-page design
```

## Run it on your computer

Needs Node 22 or newer.

The quickest look is the demo, with made-up crew, hours and goals:

```sh
npm install
npm run db:migrate:demo:local   # the demo's own local database
npm run dev:demo                # http://localhost:5173
```

To work on the real app instead:

```sh
npm run db:migrate:local   # create the local database
npm run dev                # http://localhost:5173
```

The first sign-in on the test form with `director@example.edu` creates the Director. Add everyone else on **People**. The test form works only under `npm run dev` on localhost.

To try Google sign-in locally, copy `.dev.vars.example` to `.dev.vars` and fill it in.

Checks:

```sh
npm test            # rule tests
npm run typecheck
npm run build
```

## Put it online

1. **Google sign-in.**
   - In Google Cloud Console, create an OAuth client of type "Web application". Use the college's Google Workspace project if IT allows it.
   - Add the redirect URI `https://<your-worker-address>/auth/google/callback`, and `http://localhost:5173/auth/google/callback` for local testing.
   - Set the consent screen to **Internal**, so only college accounts can use it.
2. **Settings.** In `cloudflare.config.ts`:
   - set `ALLOWED_DOMAIN` to the college's email domain
   - set `DIRECTOR_EMAIL` to your college address
3. **Database.**
   - Run `npx cf d1 create crew-hub`.
   - Paste the ID it prints into `DATABASE_ID` in `cloudflare.config.ts`.
   - Run `npm run db:migrate:remote`.
4. **Secrets.** Set these two with `npx cf workers secrets update`, or in the Cloudflare dashboard. They never go in the repo.
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
5. **Deploy.** Run `npm run deploy`.
   - Sign in with `DIRECTOR_EMAIL` first: that sign-in creates the Director account. It works only while no Director exists.
   - Then add everyone else on **People**. Only people you've added can sign in.
   - Semesters through Spring 2028 are already loaded. Add later ones on **Hours** when the college publishes them.

**Note for IT:** Crew Hub stores student names, college emails, class years, crew roles and work hours in Cloudflare D1. Check this against the college's data policies before real students are added.

## The public demo

The demo is a separate copy of Crew Hub, for showing it to people.

- **Separate from the real app.** It has its own Worker (`crew-hub-demo`) and its own database, so it never touches real data.
- **No Google sign-in.** Visitors pick a role instead: Director, Assistant Director, Lead, Assistant Lead, crew member or coach.
- **Made-up data.** Thirteen crew members, hours with three people behind, unit goals, and a semester that is always seven weeks in.
- **Resets itself.** The data resets every night at 3am Eastern. Anyone can also press **Reset demo** in the yellow bar.

To put it online:

1. Run `npx cf d1 create crew-hub-demo`, and paste the ID it prints into `DEMO_DATABASE_ID` in `cloudflare.config.ts`.
2. Run `npm run db:migrate:demo`.
3. Run `npm run deploy:demo`.

It needs no secrets. The first visit loads the made-up data.

## Changing the database

1. Edit `app/db/schema.ts`.
2. Run `npm run db:generate` and review the new file in `drizzle/`.
3. Apply it with `npm run db:migrate:local`, and later with `npm run db:migrate:remote`.

## What's next

1. **Requests.** Coach intake by web form and email, numbered tickets, the board from Submitted to Completed, assignment, review and approval, with Slack notices.
2. **Reports.** Volume, turnaround and what's outstanding.
3. **Training.** Training paths, achievements and certifications that unlock tiers.
4. **Shifts.** Availability, the schedule and swaps, feeding hours automatically.
5. **Semester evaluations.** The student's reflection, then the supervisor's notes on each outcome, with hours, requests, training and tier changes filled in as evidence. If the college has its own evaluation system, Crew Hub prepares evaluations rather than replacing it.

## License

MIT
