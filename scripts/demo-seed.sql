-- Sample people for trying Crew Hub locally. Never run this against the live
-- database. Sign in on the login page's local test form with any address here.
INSERT INTO people (id, email, name, staff_role, coach_team, year) VALUES
  ('p-dir',    'director@example.edu', 'Demo Director',  'director',           NULL,               NULL),
  ('p-ad',     'ad@example.edu',       'Sam Okafor',     'assistant_director', NULL,               NULL),
  ('p-maya',   'maya@example.edu',     'Maya Torres',    NULL,                 NULL,               'Senior'),
  ('p-jordan', 'jordan@example.edu',   'Jordan Lee',     NULL,                 NULL,               'Junior'),
  ('p-priya',  'priya@example.edu',    'Priya Shah',     NULL,                 NULL,               'Sophomore'),
  ('p-eli',    'eli@example.edu',      'Eli Brooks',     NULL,                 NULL,               'Junior'),
  ('p-nia',    'nia@example.edu',      'Nia Grant',      NULL,                 NULL,               'First-year'),
  ('p-coach',  'coach@example.edu',    'Coach Whitfield', NULL,                'Women''s Soccer',  NULL);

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
