CREATE TABLE `health_days` (
	`kind` text NOT NULL,
	`date` text NOT NULL,
	`raw` text NOT NULL,
	`synced_at` integer NOT NULL,
	PRIMARY KEY(`kind`, `date`)
);
