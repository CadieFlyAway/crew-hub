-- The five units and the Order, with their Assistant Lead seats.
INSERT INTO `units` (`id`, `name`, `short`, `color`, `secret`, `no_leads`, `tier_names`, `active`, `sort`) VALUES
  ('stats',  'Statistics & Information',       'Stats & Info',        '#1d3a8a', 0, 0, NULL, 1, 1),
  ('mgx',    'Marketing & Gameday Experience', 'Marketing & Gameday', '#e8461f', 0, 0, NULL, 1, 2),
  ('design', 'Design & Still Creatives',       'Design & Stills',     '#be185d', 0, 0, NULL, 1, 3),
  ('video',  'Video & Motion Creatives',       'Video & Motion',      '#6d28d9', 0, 0, NULL, 1, 4),
  ('bcast',  'Broadcast',                      'Broadcast',           '#0f7c86', 0, 0, NULL, 1, 5),
  ('hoot',   'The Order of the Hoot',          'Order of the Hoot',   '#6b3fa0', 1, 1, '["Not in the Order","Fledgling","Talon","Wing","Grand Owl"]', 1, 6);
--> statement-breakpoint
INSERT INTO `seats` (`id`, `unit_id`, `name`, `sort`) VALUES
  ('stats-1',  'stats',  '', 1),
  ('mgx-1',    'mgx',    '', 1),
  ('design-1', 'design', '', 1),
  ('video-1',  'video',  '', 1),
  ('bcast-1',  'bcast',  'Production', 1),
  ('bcast-2',  'bcast',  'On-air', 2);
--> statement-breakpoint
-- The audit log is append-only, enforced by the database.
CREATE TRIGGER `audit_log_no_update` BEFORE UPDATE ON `audit_log`
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `audit_log_no_delete` BEFORE DELETE ON `audit_log`
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
