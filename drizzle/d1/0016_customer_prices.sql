CREATE TABLE `customerPrice` (
	`userId` text NOT NULL,
	`productId` text NOT NULL,
	`percent` integer NOT NULL,
	`revision` text NOT NULL,
	`changedBy` text NOT NULL,
	`changedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	PRIMARY KEY(`userId`, `productId`),
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`productId`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "customer_percentage" CHECK(typeof("customerPrice"."percent")='integer' AND "customerPrice"."percent" BETWEEN 1 AND 99)
);
