-- Class year: turn the old free-text year into 1–4 where it can be read.
UPDATE `people` SET `class_year` = CASE lower(trim(`year`))
  WHEN 'first-year' THEN 1 WHEN 'first year' THEN 1 WHEN 'freshman' THEN 1
  WHEN 'sophomore' THEN 2 WHEN 'junior' THEN 3 WHEN 'senior' THEN 4
  ELSE NULL END
WHERE `staff_role` IS NULL AND `coach_team` IS NULL;
--> statement-breakpoint
-- Everyone on crew owes at least 150 hours a semester.
UPDATE `people` SET `hours_target` = 150
WHERE `staff_role` IS NULL AND `coach_team` IS NULL AND `hours_target` IS NULL;
--> statement-breakpoint
-- The college's Common Learning Outcomes, in its own words.
INSERT INTO `outcomes` (`id`, `unit_id`, `name`, `description`, `sort`) VALUES
  ('clo-professionalism', NULL, 'Professionalism & Work Ethic',
   'Accountability, effective work habits, punctuality, dependability, time management, integrity, and commitment to the well-being of the community.', 1),
  ('clo-critical-thinking', NULL, 'Critical Thinking & Problem Solving',
   'Working with available resources to creatively address issues and solve problems, and gaining confidence to make decisions.', 2),
  ('clo-communication', NULL, 'Communication',
   'The ability to convey and receive information effectively with intentionality, honesty, and confidence in both speech and writing.', 3),
  ('clo-collaboration', NULL, 'Collaboration & Teamwork',
   'Actively collaborate with peers to achieve common goals, distribute labor fairly, and hold each other accountable as committed members of a group.', 4),
  ('clo-civic-identity', NULL, 'Civic Identity',
   'Understanding your active influence within the community and how your decisions directly impact the work around you.', 5);
