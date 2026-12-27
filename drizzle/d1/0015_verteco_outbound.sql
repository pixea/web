CREATE TABLE `invoiceDelivery` (
	`invoiceId` text PRIMARY KEY NOT NULL,
	`idempotencyKey` text NOT NULL,
	`sender` text NOT NULL,
	`receiver` text NOT NULL,
	`payload` text NOT NULL,
	`checksum` text NOT NULL,
	`state` text NOT NULL,
	`providerId` text,
	`messageId` text,
	`attemptedAt` text,
	`checkedAt` text,
	`sentAt` text,
	`deliveredAt` text,
	`report` text,
	`reason` text,
	FOREIGN KEY (`invoiceId`) REFERENCES `invoice`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "invoice_delivery_state_valid" CHECK("invoiceDelivery"."state" IN ('ready','sending','unknown','pending','delivered','failed') AND ("invoiceDelivery"."state" NOT IN ('pending','delivered') OR "invoiceDelivery"."providerId" IS NOT NULL) AND ("invoiceDelivery"."state"<>'delivered' OR "invoiceDelivery"."deliveredAt" IS NOT NULL)),
	CONSTRAINT "invoice_delivery_payload" CHECK(length("invoiceDelivery"."payload") > 0 AND length("invoiceDelivery"."checksum") = 64 AND "invoiceDelivery"."checksum" NOT GLOB '*[^0-9a-f]*' AND "invoiceDelivery"."sender" <> "invoiceDelivery"."receiver")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoiceDelivery_idempotencyKey_unique` ON `invoiceDelivery` (`idempotencyKey`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoiceDelivery_checksum_unique` ON `invoiceDelivery` (`checksum`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoiceDelivery_providerId_unique` ON `invoiceDelivery` (`providerId`);--> statement-breakpoint
CREATE INDEX `invoice_delivery_state` ON `invoiceDelivery` (`state`,`checkedAt`);