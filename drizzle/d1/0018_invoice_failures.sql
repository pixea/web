CREATE TABLE `invoiceFailure` (
	`orderId` text NOT NULL,
	`kind` text NOT NULL,
	`previousId` text,
	`reason` text NOT NULL,
	`attemptedAt` text NOT NULL,
	PRIMARY KEY(`orderId`, `kind`),
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`previousId`) REFERENCES `invoice`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "invoice_failure_kind" CHECK("invoiceFailure"."kind" IN ('advance','supply','correction') AND ("invoiceFailure"."kind"='correction')=("invoiceFailure"."previousId" IS NOT NULL)),
	CONSTRAINT "invoice_failure_reason" CHECK("invoiceFailure"."reason" IN ('ledger','provider','validation'))
);
--> statement-breakpoint
CREATE INDEX `invoice_delivery_attention` ON `invoiceDelivery` (`attemptedAt`) WHERE "invoiceDelivery"."state"<>'delivered' OR (json_extract("invoiceDelivery"."report",'$.state') IS NOT 'not_required' AND coalesce(json_extract("invoiceDelivery"."report",'$.outcome'),json_extract("invoiceDelivery"."report",'$.c5ResponseCode'),'') NOT IN ('accepted','AP'));