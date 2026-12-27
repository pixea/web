CREATE TABLE `supportMessage` (
	`id` text PRIMARY KEY NOT NULL,
	`threadId` text,
	`messageId` text,
	`body` text,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`reviewed` text,
	FOREIGN KEY (`threadId`) REFERENCES `supportThread`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "support_body" CHECK(("supportMessage"."threadId" is null and "supportMessage"."body" is null and "supportMessage"."messageId" is null) or ("supportMessage"."threadId" is not null and "supportMessage"."body" is not null and length("supportMessage"."body") between 1 and 4000))
);
--> statement-breakpoint
CREATE INDEX `support_thread` ON `supportMessage` (`threadId`,`created`);--> statement-breakpoint
CREATE INDEX `support_recent` ON `supportMessage` (`created`);--> statement-breakpoint
CREATE INDEX `support_pending` ON `supportMessage` (`created`) WHERE "supportMessage"."reviewed" is null;--> statement-breakpoint
CREATE TABLE `supportThread` (
	`id` text PRIMARY KEY NOT NULL,
	`mailbox` text NOT NULL,
	`contact` text NOT NULL,
	`subject` text NOT NULL,
	`address` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supportThread_address_unique` ON `supportThread` (`address`);--> statement-breakpoint
CREATE INDEX `support_contact` ON `supportThread` (`contact`);--> statement-breakpoint
ALTER TABLE `directMail` ADD `replyId` text REFERENCES supportMessage(id);--> statement-breakpoint
CREATE INDEX `direct_reply` ON `directMail` (`replyId`);