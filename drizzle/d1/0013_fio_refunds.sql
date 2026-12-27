CREATE TABLE `refundDraft` (
	`id` text PRIMARY KEY NOT NULL,
	`creditId` text NOT NULL,
	`orderId` text NOT NULL,
	`paymentId` text,
	`cents` integer NOT NULL,
	`beneficiary` text NOT NULL,
	`iban` text NOT NULL,
	`preparedBy` text NOT NULL,
	`preparedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`submittedBy` text,
	`submittedAt` text,
	`instruction` text,
	`settledId` text,
	`status` text DEFAULT 'draft' NOT NULL,
	FOREIGN KEY (`creditId`) REFERENCES `invoice`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`paymentId`) REFERENCES `bankMovement`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`settledId`) REFERENCES `bankMovement`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "refund_amount" CHECK("refundDraft"."cents">0),
	CONSTRAINT "refund_status" CHECK("refundDraft"."status" IN ('draft','submitting','review','pending','rejected','settled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `refundDraft_creditId_unique` ON `refundDraft` (`creditId`);--> statement-breakpoint
CREATE UNIQUE INDEX `refundDraft_instruction_unique` ON `refundDraft` (`instruction`);--> statement-breakpoint
CREATE UNIQUE INDEX `refundDraft_settledId_unique` ON `refundDraft` (`settledId`);--> statement-breakpoint
CREATE INDEX `refund_order` ON `refundDraft` (`orderId`);