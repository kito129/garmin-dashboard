CREATE TABLE `plan_proposals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`plan_id` integer NOT NULL,
	`origin` text NOT NULL,
	`thread_id` text,
	`week_start` text,
	`base_revision` integer NOT NULL,
	`summary` text NOT NULL,
	`changes` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`plan_id`) REFERENCES `training_plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `planned_workouts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`plan_id` integer NOT NULL,
	`date` text NOT NULL,
	`slot` integer DEFAULT 0 NOT NULL,
	`sport` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`spec` text,
	`steps` text,
	`duration_s` real,
	`distance_m` real,
	`intensity` text DEFAULT 'low' NOT NULL,
	`fixed` integer DEFAULT false NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`edited` integer DEFAULT false NOT NULL,
	`activity_id` integer,
	`status` text DEFAULT 'planned' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `training_plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`activity_id`) REFERENCES `activities`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `planned_workouts_plan_date_idx` ON `planned_workouts` (`plan_id`,`date`);--> statement-breakpoint
CREATE TABLE `training_goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`sport` text NOT NULL,
	`event_date` text NOT NULL,
	`distance_m` real,
	`elev_gain_m` real,
	`target_time_s` real,
	`priority` text DEFAULT 'A' NOT NULL,
	`notes` text,
	`result_activity_id` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`result_activity_id`) REFERENCES `activities`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `training_goals_date_idx` ON `training_goals` (`event_date`);--> statement-breakpoint
CREATE TABLE `training_plans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`goal_id` integer,
	`name` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`inputs` text,
	`skeleton` text,
	`rationale` text,
	`generation` text,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `training_goals`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `training_plans_one_active` ON `training_plans` (`status`) WHERE status = 'active';