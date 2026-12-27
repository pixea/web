CREATE TABLE `invoice` (
	`id` text PRIMARY KEY NOT NULL,
	`orderId` text NOT NULL,
	`kind` text NOT NULL,
	`originalId` text,
	`sellerId` text NOT NULL,
	`series` text NOT NULL,
	`sequence` integer NOT NULL,
	`number` text NOT NULL,
	`event` text NOT NULL,
	`issuedAt` text NOT NULL,
	`issuedBy` text NOT NULL,
	`issueDate` text NOT NULL,
	`supplyDate` text NOT NULL,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`netCents` integer NOT NULL,
	`vatCents` integer NOT NULL,
	`grossCents` integer NOT NULL,
	`appliedCents` integer NOT NULL,
	`balanceCents` integer NOT NULL,
	`snapshot` text NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`originalId`) REFERENCES `invoice`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "invoice_kind" CHECK(("invoice"."kind" IN ('advance','supply') AND "invoice"."originalId" IS NULL) OR ("invoice"."kind"='correction' AND "invoice"."originalId" IS NOT NULL AND "invoice"."originalId"<>"invoice"."id")),
	CONSTRAINT "invoice_amounts" CHECK("invoice"."currency"='EUR' AND "invoice"."grossCents"="invoice"."netCents"+"invoice"."vatCents" AND "invoice"."balanceCents"="invoice"."grossCents"-"invoice"."appliedCents" AND "invoice"."appliedCents" BETWEEN 0 AND max(0,"invoice"."grossCents") AND ("invoice"."kind"='correction' OR "invoice"."grossCents">0)),
	CONSTRAINT "invoice_number" CHECK("invoice"."sequence">0 AND "invoice"."number"="invoice"."series"||'-'||printf('%06d',"invoice"."sequence"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_number_unique` ON `invoice` (`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_event_unique` ON `invoice` (`event`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_series` ON `invoice` (`sellerId`,`series`,`sequence`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_supply` ON `invoice` (`orderId`) WHERE "invoice"."kind"='supply';--> statement-breakpoint
CREATE INDEX `invoice_order` ON `invoice` (`orderId`,`issuedAt`);--> statement-breakpoint
CREATE INDEX `invoice_link` ON `invoice` (`originalId`);