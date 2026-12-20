CREATE TABLE `studio` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`accent` text NOT NULL,
	`logo` text,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `studio_owner_unique` ON `studio` (`owner`);--> statement-breakpoint
CREATE UNIQUE INDEX `studio_slug_unique` ON `studio` (`slug`);--> statement-breakpoint
ALTER TABLE `gallery` ADD `studioId` text REFERENCES studio(id) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE `gallery` ADD `shared` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `gallery` ADD `coverId` text;