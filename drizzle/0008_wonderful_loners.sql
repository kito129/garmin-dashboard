CREATE TABLE `injuries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`area` text NOT NULL,
	`side` text,
	`kind` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`status` text DEFAULT 'active' NOT NULL,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pain_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`injury_id` integer NOT NULL,
	`date` text NOT NULL,
	`during` integer,
	`next_morning` integer,
	`activity_id` integer,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`injury_id`) REFERENCES `injuries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`activity_id`) REFERENCES `activities`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `pain_logs_injury_date_idx` ON `pain_logs` (`injury_id`,`date`);