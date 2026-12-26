CREATE TABLE `galleryRecipient` (
	`galleryId` text NOT NULL,
	`userId` text NOT NULL,
	`invitation` text NOT NULL,
	`locale` text NOT NULL,
	`downloaded` integer,
	PRIMARY KEY(`galleryId`, `userId`),
	FOREIGN KEY (`galleryId`) REFERENCES `gallery`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `retentionLog` (
	`key` text PRIMARY KEY NOT NULL,
	`since` integer NOT NULL,
	`state` text NOT NULL,
	`reason` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `gallery` ADD `retentionDays` integer DEFAULT 90 NOT NULL;--> statement-breakpoint
ALTER TABLE `gallery` ADD `expiresAt` integer;--> statement-breakpoint
ALTER TABLE `gallery` ADD `ownerLocale` text DEFAULT 'sk' NOT NULL;--> statement-breakpoint
ALTER TABLE `order` ADD `photoExpires` integer;--> statement-breakpoint
ALTER TABLE `order` ADD `photoHold` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `reminderLocale` text;