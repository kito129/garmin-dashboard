ALTER TABLE `training_goals` ADD `reference_activity_id` integer REFERENCES activities(id);--> statement-breakpoint
ALTER TABLE `training_goals` ADD `date_status` text DEFAULT 'confirmed' NOT NULL;