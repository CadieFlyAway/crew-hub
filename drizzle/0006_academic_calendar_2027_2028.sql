-- Warren Wilson College academic calendar, undergraduate dates, from
-- warren-wilson.edu/academics/calendar (read December 2026).
-- Work runs from the first day of classes to the college's "Last Day of
-- Semester and Work". Fall 2026 had ended by then, so it isn't included.
INSERT INTO `semesters` (`id`, `name`, `starts`, `ends`) VALUES
  ('sem-2027-spring', 'Spring 2027', '2027-01-19', '2027-05-05'),
  ('sem-2027-fall',   'Fall 2027',   '2027-08-25', '2027-12-14'),
  ('sem-2028-spring', 'Spring 2028', '2028-01-18', '2028-05-03');
--> statement-breakpoint
-- break and closed pause hour pace; event and required don't.
INSERT INTO `calendar_events` (`id`, `name`, `starts`, `ends`, `kind`) VALUES
  ('cal-2027-mlk',        'Martin Luther King Jr. Day (college closed)', '2027-01-18', '2027-01-18', 'closed'),
  ('cal-2027-spring-brk', 'Spring Break',                                '2027-03-06', '2027-03-14', 'break'),
  ('cal-2027-work-day',   'Work Day (no classes)',                       '2027-04-08', '2027-04-08', 'event'),
  ('cal-2027-capstone',   'Spring Capstone Carnival (attendance required)', '2027-04-29', '2027-04-30', 'required'),
  ('cal-2027-exams-s',    'Exam days',                                   '2027-05-01', '2027-05-05', 'event'),
  ('cal-2027-commence',   'Commencement',                                '2027-05-08', '2027-05-08', 'event'),
  ('cal-2027-labor',      'Labor Day (college closed)',                  '2027-09-06', '2027-09-06', 'closed'),
  ('cal-2027-homecoming', 'Homecoming',                                  '2027-10-01', '2027-10-03', 'event'),
  ('cal-2027-fall-brk',   'Fall Break',                                  '2027-10-09', '2027-10-17', 'break'),
  ('cal-2027-veterans',   'Veterans Day (college closed)',               '2027-11-11', '2027-11-11', 'closed'),
  ('cal-2027-thanks',     'Thanksgiving Break (college closed)',         '2027-11-24', '2027-11-26', 'closed'),
  ('cal-2027-showcase',   'Winter Showcase (attendance required)',       '2027-12-09', '2027-12-09', 'required'),
  ('cal-2027-exams-f',    'Exam days',                                   '2027-12-10', '2027-12-14', 'event'),
  ('cal-2028-mlk',        'Martin Luther King Jr. Day (college closed)', '2028-01-17', '2028-01-17', 'closed'),
  ('cal-2028-spring-brk', 'Spring Break',                                '2028-03-04', '2028-03-12', 'break'),
  ('cal-2028-work-day',   'Work Day (no classes)',                       '2028-04-06', '2028-04-06', 'event'),
  ('cal-2028-capstone',   'Spring Capstone Carnival (attendance required)', '2028-04-27', '2028-04-28', 'required'),
  ('cal-2028-exams-s',    'Exam days',                                   '2028-04-29', '2028-05-03', 'event'),
  ('cal-2028-commence',   'Commencement',                                '2028-05-06', '2028-05-06', 'event');
