CREATE TABLE `orderReply` (
	`id` text PRIMARY KEY NOT NULL,
	`orderId` text,
	`body` text,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`reviewed` text,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "order_reply_body" CHECK("orderReply"."body" is null or ("orderReply"."orderId" is not null and length("orderReply"."body") between 1 and 2000))
);
--> statement-breakpoint
CREATE INDEX `order_reply_history` ON `orderReply` (`orderId`,`created`);--> statement-breakpoint
CREATE INDEX `order_reply_pending` ON `orderReply` (`created`) WHERE "orderReply"."reviewed" is null;--> statement-breakpoint
CREATE TABLE `orderReplyAddress` (
	`orderId` text PRIMARY KEY NOT NULL,
	`address` text NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orderReplyAddress_address_unique` ON `orderReplyAddress` (`address`);--> statement-breakpoint
ALTER TABLE `outbox` ADD `created` text;