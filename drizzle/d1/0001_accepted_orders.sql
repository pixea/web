CREATE TABLE `feedback` (
	`orderId` text PRIMARY KEY NOT NULL,
	`response` text NOT NULL,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`orderId` text NOT NULL,
	`staff` integer NOT NULL,
	`revision` integer NOT NULL,
	`status` text NOT NULL,
	`note` text,
	`payload` text,
	`lease` text,
	`tried` text,
	`sent` text,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `mail_queue` ON `outbox` (`orderId`,`staff`,`sent`,`revision`);--> statement-breakpoint
ALTER TABLE `order` ADD `reference` text;--> statement-breakpoint
ALTER TABLE `order` ADD `checkoutKey` text;--> statement-breakpoint
ALTER TABLE `order` ADD `owner` text;--> statement-breakpoint
ALTER TABLE `order` ADD `total` integer;--> statement-breakpoint
ALTER TABLE `order` ADD `snapshot` text;--> statement-breakpoint
ALTER TABLE `order` ADD `revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `order` ADD `settledBy` text;--> statement-breakpoint
ALTER TABLE `order` ADD `settledAt` text;--> statement-breakpoint
ALTER TABLE `order` ADD `settledCents` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `order_reference_unique` ON `order` (`reference`);--> statement-breakpoint
CREATE UNIQUE INDEX `order_checkoutKey_unique` ON `order` (`checkoutKey`);--> statement-breakpoint
CREATE INDEX `orders_by_email` ON `order` (`email`,`created`);--> statement-breakpoint
CREATE INDEX `orders_by_status` ON `order` (`status`,`created`,`id`);