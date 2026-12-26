CREATE TABLE `orderCorrection` (
	`id` text PRIMARY KEY NOT NULL,
	`orderId` text NOT NULL,
	`version` integer NOT NULL,
	`requestedBy` text,
	`requestedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`flags` text NOT NULL,
	`uploads` text DEFAULT '[]' NOT NULL,
	`response` text,
	`submittedAt` text,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requestedBy`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `correction_history` ON `orderCorrection` (`orderId`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `pending_correction` ON `orderCorrection` (`orderId`) WHERE "orderCorrection"."submittedAt" IS NULL;