CREATE TABLE `orderPhoto` (
	`objectKey` text NOT NULL,
	`orderId` text NOT NULL,
	PRIMARY KEY(`objectKey`, `orderId`),
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `photos_by_order` ON `orderPhoto` (`orderId`);--> statement-breakpoint
CREATE INDEX `pending_mail` ON `outbox` (`created`,`orderId`) WHERE "outbox"."sent" is null;