CREATE TABLE `feedback` (
	`orderId` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`message` text NOT NULL,
	`rating` integer NOT NULL,
	`percent` integer NOT NULL,
	`redeemedBy` text,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`redeemedBy`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `rewards` ON `feedback` (`email`,`redeemedBy`);--> statement-breakpoint
CREATE TABLE `gallery` (
	`id` text PRIMARY KEY NOT NULL,
	`author` text NOT NULL,
	`title` text NOT NULL,
	`token` text NOT NULL,
	`photos` text DEFAULT '[]' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`author`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `gallery_token_unique` ON `gallery` (`token`);--> statement-breakpoint
CREATE TABLE `outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`orderId` text NOT NULL,
	`staff` integer NOT NULL,
	`status` text NOT NULL,
	`note` text,
	`sent` integer DEFAULT false NOT NULL,
	`revision` integer NOT NULL,
	`noteOnly` integer DEFAULT false NOT NULL,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification` ON `outbox` (`orderId`,`revision`,`staff`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`reward` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `order` ADD `reference` text;--> statement-breakpoint
ALTER TABLE `order` ADD `owner` text;--> statement-breakpoint
ALTER TABLE `order` ADD `revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `order` ADD `total` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `order` ADD `snapshot` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `order_reference_unique` ON `order` (`reference`);--> statement-breakpoint
CREATE INDEX `customer_history` ON `order` (`email`,`created`);--> statement-breakpoint
CREATE INDEX `order_queue` ON `order` (`status`,`created`);--> statement-breakpoint
ALTER TABLE `product` ADD `materials` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `reduction` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `photographer` integer DEFAULT false NOT NULL;