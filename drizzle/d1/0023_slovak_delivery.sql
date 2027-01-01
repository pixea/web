CREATE TABLE `deliverySettings` (
	`id` integer PRIMARY KEY NOT NULL,
	`packeta` integer NOT NULL,
	`dpd` integer NOT NULL,
	`cod` integer NOT NULL,
	`locations` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `packetaDraft` (
	`orderId` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`barcode` text,
	`created` integer NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE cascade
);
