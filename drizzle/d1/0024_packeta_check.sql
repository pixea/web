CREATE TABLE `packetaCheck` (
	`id` integer PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`branches` integer,
	`boxes` integer,
	`checkedAt` integer
);
