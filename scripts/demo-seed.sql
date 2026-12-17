-- Sample people for trying Crew Hub locally. Never run this against the live
-- database. Sign in on the login page's local test form with any address here.
INSERT INTO people (id, email, name, staff_role, coach_team, class_year, hours_target) VALUES
  ('p-dir',    'director@example.edu', 'Demo Director',   'director',           NULL,              NULL, NULL),
  ('p-ad',     'ad@example.edu',       'Sam Okafor',      'assistant_director', NULL,              NULL, NULL),
  ('p-maya',   'maya@example.edu',     'Maya Torres',     NULL,                 NULL,              4,    180),
  ('p-jordan', 'jordan@example.edu',   'Jordan Lee',      NULL,                 NULL,              3,    150),
  ('p-priya',  'priya@example.edu',    'Priya Shah',      NULL,                 NULL,              2,    150),
  ('p-eli',    'eli@example.edu',      'Eli Brooks',      NULL,                 NULL,              3,    240),
  ('p-nia',    'nia@example.edu',      'Nia Grant',       NULL,                 NULL,              1,    150),
  ('p-coach',  'coach@example.edu',    'Coach Whitfield', NULL,                 'Women''s Soccer', NULL, NULL);

INSERT INTO memberships (person_id, unit_id, tier, seat_id) VALUES
  ('p-maya',   'bcast',  4, NULL),
  ('p-jordan', 'bcast',  3, 'bcast-1'),
  ('p-eli',    'bcast',  3, 'bcast-2'),
  ('p-priya',  'bcast',  2, NULL),
  ('p-nia',    'bcast',  1, NULL),
  ('p-jordan', 'stats',  4, NULL),
  ('p-priya',  'design', 3, 'design-1'),
  ('p-nia',    'design', 2, NULL),
  ('p-eli',    'video',  2, NULL),
  ('p-priya',  'hoot',   1, NULL);

-- A semester that is always seven weeks in, whenever the demo is loaded. It
-- replaces any real semester it overlaps, in the local database only.
DELETE FROM semesters WHERE starts <= date('now', '+56 days') AND ends >= date('now', '-48 days');
INSERT INTO semesters (id, name, starts, ends) VALUES
  ('sem-demo', 'Demo semester', date('now', '-48 days'), date('now', '+56 days'));

-- A break that has passed and two dates coming up.
INSERT INTO calendar_events (id, name, starts, ends, kind) VALUES
  ('cal-demo-break', 'Demo break', date('now', '-25 days'), date('now', '-21 days'), 'break'),
  ('cal-demo-home',  'Homecoming', date('now', '+9 days'),  date('now', '+11 days'), 'event'),
  ('cal-demo-show',  'Showcase (attendance required)', date('now', '+20 days'), date('now', '+20 days'), 'required');

-- Some hours: Priya is on pace, Nia is behind, a few wait for approval.
INSERT INTO hour_entries (id, person_id, unit_id, date, minutes, note, status, approved_by) VALUES
  ('h1', 'p-priya', 'design', date('now', '-40 days'), 1800, 'Fall media guide layout', 'approved', 'p-dir'),
  ('h2', 'p-priya', 'bcast',  date('now', '-30 days'), 1500, 'Soccer streams, camera 2', 'approved', 'p-maya'),
  ('h3', 'p-priya', 'design', date('now', '-12 days'), 1200, 'Gameday graphics', 'approved', 'p-dir'),
  ('h4', 'p-priya', 'design', date('now', '-2 days'),  150,  'Senior night posters', 'pending', NULL),
  ('h5', 'p-nia',   'bcast',  date('now', '-20 days'), 600,  'Volleyball stream setup', 'approved', 'p-maya'),
  ('h6', 'p-nia',   'bcast',  date('now', '-1 days'),  180,  'Volleyball stream, graphics', 'pending', NULL),
  ('h7', 'p-jordan','stats',  date('now', '-3 days'),  240,  'Basketball stats', 'pending', NULL),
  ('h8', 'p-eli',   'bcast',  date('now', '-5 days'),  4800, 'Broadcast season so far', 'approved', 'p-dir');

-- Example unit goals. Leads and staff edit these on the Outcomes page.
INSERT INTO outcomes (id, unit_id, name, description, sort) VALUES
  ('goal-stats-1', 'stats', 'Accurate live stats', 'Keep a clean, verified book for any sport we cover.', 1),
  ('goal-bcast-1', 'bcast', 'Run a camera position', 'Frame, follow and cut-ready shots for a full game.', 1),
  ('goal-bcast-2', 'bcast', 'On-air delivery', 'Call a game clearly, with prep notes and correct pronunciations.', 2);
