CREATE TABLE `staffNote` (
	`id` text PRIMARY KEY NOT NULL,
	`orderId` text,
	`userId` text,
	`body` text NOT NULL,
	`changedBy` text,
	`changedAt` integer NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "staff_note_subject" CHECK(("staffNote"."orderId" is null) <> ("staffNote"."userId" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `staffNote_orderId_unique` ON `staffNote` (`orderId`);--> statement-breakpoint
CREATE UNIQUE INDEX `staffNote_userId_unique` ON `staffNote` (`userId`);
