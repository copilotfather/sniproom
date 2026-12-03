CREATE TABLE `pastes` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`content` text NOT NULL,
	`language` text DEFAULT 'plaintext' NOT NULL,
	`visibility` text DEFAULT 'public' NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text,
	`delete_token_hash` text NOT NULL,
	`ip_hash` text NOT NULL,
	`view_count` integer DEFAULT 0 NOT NULL
);
