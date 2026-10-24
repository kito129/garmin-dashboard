CREATE TABLE `ai_insights` (
	`scope` text NOT NULL,
	`ref` text NOT NULL,
	`content` text NOT NULL,
	`model` text NOT NULL,
	`prompt_version` integer NOT NULL,
	`input_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`scope`, `ref`)
);
