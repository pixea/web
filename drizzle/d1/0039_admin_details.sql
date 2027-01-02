CREATE TABLE `accountingSent` (
	`period` text PRIMARY KEY NOT NULL,
	`revision` text NOT NULL,
	`sentAt` integer NOT NULL,
	`sentBy` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `postponed` (
	`key` text PRIMARY KEY NOT NULL,
	`until` integer NOT NULL,
	`changedBy` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `productVersion` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`productId` text NOT NULL,
	`value` text NOT NULL,
	`changedBy` text NOT NULL,
	`changedAt` integer NOT NULL,
	FOREIGN KEY (`productId`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `version_by_product` ON `productVersion` (`productId`,`id`);--> statement-breakpoint
ALTER TABLE `bankMovement` ADD `sender` text;