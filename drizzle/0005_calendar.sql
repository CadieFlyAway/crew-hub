CREATE TABLE `calendar_events` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`starts` text NOT NULL,
	`ends` text NOT NULL,
	`kind` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `calendar_starts` ON `calendar_events` (`starts`);