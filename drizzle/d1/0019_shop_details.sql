CREATE TABLE `shopDetails` (
	`id` integer PRIMARY KEY NOT NULL,
	`details` text NOT NULL,
	`changedBy` text,
	`changedAt` integer NOT NULL,
	FOREIGN KEY (`changedBy`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
