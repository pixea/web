CREATE TABLE `bankMovement` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`booked` text NOT NULL,
	`reference` text,
	`cents` integer NOT NULL,
	`currency` text NOT NULL,
	`orderId` text,
	`reason` text NOT NULL,
	`invoiceEvent` text,
	`reviewed` text,
	`reviewer` text,
	`decision` text,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bankMovement_invoiceEvent_unique` ON `bankMovement` (`invoiceEvent`);--> statement-breakpoint
CREATE INDEX `unreviewed_transfers` ON `bankMovement` (`reviewed`,`booked`);--> statement-breakpoint
CREATE INDEX `movement_by_order` ON `bankMovement` (`orderId`);--> statement-breakpoint
CREATE TABLE `bankSync` (
	`source` text PRIMARY KEY NOT NULL,
	`cursor` text NOT NULL,
	`lastSync` text NOT NULL
);
