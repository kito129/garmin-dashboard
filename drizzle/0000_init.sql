CREATE TABLE `activities` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text,
	`type_key` text NOT NULL,
	`sport` text NOT NULL,
	`event_type` text,
	`start_local` text NOT NULL,
	`start_utc` integer NOT NULL,
	`distance_m` real,
	`duration_s` real,
	`moving_s` real,
	`elapsed_s` real,
	`elev_gain_m` real,
	`elev_loss_m` real,
	`avg_speed_mps` real,
	`max_speed_mps` real,
	`avg_hr` real,
	`max_hr` real,
	`calories` real,
	`avg_power_w` real,
	`norm_power_w` real,
	`avg_cadence` real,
	`aerobic_te` real,
	`anaerobic_te` real,
	`training_load` real,
	`start_lat` real,
	`start_lon` real,
	`location_name` text,
	`favorite` integer DEFAULT false NOT NULL,
	`raw` text NOT NULL,
	`fit_status` text DEFAULT 'pending' NOT NULL,
	`fit_error` text,
	`synced_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `activities_start_idx` ON `activities` (`start_utc`);--> statement-breakpoint
CREATE INDEX `activities_sport_idx` ON `activities` (`sport`,`start_utc`);--> statement-breakpoint
CREATE TABLE `activity_fit` (
	`activity_id` integer PRIMARY KEY NOT NULL,
	`streams` blob,
	`laps` text,
	`session` text,
	`time_in_zone` text,
	`lengths` text,
	`parsed_at` integer NOT NULL,
	FOREIGN KEY (`activity_id`) REFERENCES `activities`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_state` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
