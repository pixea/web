CREATE TABLE `gallery` (
	`id` text PRIMARY KEY NOT NULL,
	`photographerId` text NOT NULL,
	`title` text NOT NULL,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`coverId` text,
	`share` text,
	`host` text,
	FOREIGN KEY (`photographerId`) REFERENCES `photographer`(`userId`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `gallery_by_owner` ON `gallery` (`photographerId`,`created`);--> statement-breakpoint
CREATE TABLE `galleryPhoto` (
	`id` text PRIMARY KEY NOT NULL,
	`galleryId` text NOT NULL,
	`name` text NOT NULL,
	`size` integer NOT NULL,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`ready` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`galleryId`) REFERENCES `gallery`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `photo_by_gallery` ON `galleryPhoto` (`galleryId`,`created`);--> statement-breakpoint
CREATE TABLE `photographer` (
	`userId` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`slug` text,
	`name` text,
	`accent` text,
	`logo` text,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `photographer_slug_unique` ON `photographer` (`slug`);