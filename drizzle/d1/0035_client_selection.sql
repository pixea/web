CREATE TABLE `gallerySelection` (
	`id` text PRIMARY KEY NOT NULL,
	`galleryId` text NOT NULL,
	`name` text,
	`photos` text NOT NULL,
	`sent` integer NOT NULL,
	`seen` integer,
	FOREIGN KEY (`galleryId`) REFERENCES `gallery`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `selection_by_gallery` ON `gallerySelection` (`galleryId`,`sent`);--> statement-breakpoint
ALTER TABLE `gallery` ADD `client` text;--> statement-breakpoint
ALTER TABLE `gallery` ADD `allowDownload` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `gallery` ADD `allowPrint` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `gallery` ADD `opened` integer;--> statement-breakpoint
ALTER TABLE `gallery` ADD `downloaded` integer;--> statement-breakpoint
ALTER TABLE `galleryPhoto` ADD `section` text;
