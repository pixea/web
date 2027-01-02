CREATE TABLE `parcel` (
	`orderId` text PRIMARY KEY NOT NULL,
	`packed` text NOT NULL,
	`tracking` text,
	FOREIGN KEY (`orderId`) REFERENCES `order`(`id`) ON UPDATE no action ON DELETE cascade
);
