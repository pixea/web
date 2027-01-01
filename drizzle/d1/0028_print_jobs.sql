CREATE TABLE `misprint` (
	`id` text PRIMARY KEY NOT NULL,
	`orderId` text NOT NULL,
	`itemId` text NOT NULL,
	`photo` text,
	`copies` integer NOT NULL,
	`reason` text NOT NULL,
	`created` text NOT NULL,
	`finished` text,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `misprints_by_finished` ON `misprint` (`finished`,`orderId`);--> statement-breakpoint
CREATE TABLE `printJob` (
	`orderId` text NOT NULL,
	`itemId` text NOT NULL,
	`started` text NOT NULL,
	`finished` text,
	PRIMARY KEY(`orderId`, `itemId`),
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `print_jobs_by_finished` ON `printJob` (`finished`);