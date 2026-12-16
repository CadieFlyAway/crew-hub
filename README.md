# Crew Hub

A concept prototype for managing a student sports information crew at a work college.

Open `index.html` in a browser. It is a single self-contained page with no build step. Use the **Viewing as** menu to switch between Director, Assistant Director, Lead, Assistant Lead, Crew Member and Coach. **Reset demo** restores the sample data.

All people, games and requests are sample data. Changes are saved in the browser only.

## What it covers

- **Units:** one shared crew across five units (Statistics & Information, Marketing & Gameday Experience, Design & Still Creatives, Video & Motion Creatives, Broadcast). Each person holds a tier in every unit they join: Apprentice → Member → Assistant Lead → Lead. One Lead per unit, with one or two Assistant Lead seats.
- **Training:** learn and practice steps for each tier, with sign-off from a Lead or the Director.
- **Shifts:** game-day roles that require a unit and minimum tier.
- **Requests:** ticketing that replaces Jira. Coaches submit by web form or email, tickets get a number and division automatically, move across a five-column board (Submitted → Assigned → In Progress → In Review → Completed), and are assigned by qualification and workload. Every ticket keeps an audit history.
- **Notifications:** Slack messages to channels and individuals (previewed in the prototype).
- **Reports:** production volume, turnaround, outstanding requests and revision rate by division.
- **The Order of the Hoot:** an invite-only mascot crew, visible only to the Director and its members.

## Planned for the real build

- College Google sign-in limited to the college domain
- A real requests inbox for email intake
- A Slack app for notifications
- A shared database in place of browser storage
- An hours export for the Work Program
