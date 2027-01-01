CREATE TABLE `studioMargin` (
	`orderId` text NOT NULL,
	`itemId` text NOT NULL,
	`photographerId` text NOT NULL,
	`galleryId` text NOT NULL,
	`percent` integer NOT NULL,
	`base` integer NOT NULL,
	`cents` integer NOT NULL,
	PRIMARY KEY(`orderId`, `itemId`),
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "studio_margin_amount" CHECK("studioMargin"."cents" > 0 AND "studioMargin"."cents" <= "studioMargin"."base")
);
--> statement-breakpoint
CREATE INDEX `studio_margin_by_owner` ON `studioMargin` (`photographerId`,`orderId`);--> statement-breakpoint
CREATE TABLE `studioRate` (
	`photographerId` text PRIMARY KEY NOT NULL,
	`percent` integer NOT NULL,
	`mode` text DEFAULT 'margin' NOT NULL,
	`revision` text NOT NULL,
	`changedBy` text NOT NULL,
	`changedAt` integer NOT NULL,
	FOREIGN KEY (`photographerId`) REFERENCES `photographer`(`userId`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "studio_percent" CHECK(typeof("studioRate"."percent")='integer' AND "studioRate"."percent" BETWEEN 1 AND 99),
	CONSTRAINT "studio_mode" CHECK("studioRate"."mode" IN ('margin','client'))
);
