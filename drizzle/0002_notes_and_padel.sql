CREATE TABLE `activity_notes` (
	`activity_id` integer PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`activity_id`) REFERENCES `activities`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `padel_matches` (
	`activity_id` integer PRIMARY KEY NOT NULL,
	`sets` text NOT NULL,
	`partner` text,
	`opponents` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`activity_id`) REFERENCES `activities`(`id`) ON UPDATE no action ON DELETE cascade
);
