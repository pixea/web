CREATE TABLE `feedbackLabel` (
	`orderId` text PRIMARY KEY NOT NULL,
	`labels` text NOT NULL,
	`changedBy` text,
	`changedAt` integer NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `feedback`(`orderId`) ON UPDATE no action ON DELETE cascade
);
