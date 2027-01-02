CREATE TABLE `stockMove` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`request` text NOT NULL,
	`name` text NOT NULL,
	`unit` text NOT NULL,
	`kind` text NOT NULL,
	`quantity` real NOT NULL,
	`unitCost` real,
	`at` text NOT NULL,
	`changedBy` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_moves_by_request` ON `stockMove` (`request`,`name`,`unit`);--> statement-breakpoint
CREATE INDEX `stock_moves_by_material` ON `stockMove` (`name`,`unit`,`kind`);--> statement-breakpoint
CREATE TABLE `supply` (
	`name` text NOT NULL,
	`unit` text NOT NULL,
	`supplier` text DEFAULT '' NOT NULL,
	`leadDays` integer DEFAULT 7 NOT NULL,
	`pack` real,
	`ordered` real,
	`orderedAt` integer,
	PRIMARY KEY(`name`, `unit`)
);
