CREATE TABLE `feedbackPublication` (
	`orderId` text PRIMARY KEY NOT NULL,
	`locale` text NOT NULL,
	`permissionVersion` text NOT NULL,
	`consentedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`withdrawnAt` text,
	`excerpt` text,
	`publishedAt` text,
	`publishedBy` text,
	`hiddenAt` text,
	`hiddenBy` text,
	`revision` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`orderId`) REFERENCES `feedback`(`orderId`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "feedback_language" CHECK("feedbackPublication"."locale" IN ('sk','en')),
	CONSTRAINT "feedback_publication" CHECK(("feedbackPublication"."publishedAt" IS NULL AND "feedbackPublication"."publishedBy" IS NULL AND "feedbackPublication"."excerpt" IS NULL) OR ("feedbackPublication"."publishedAt" IS NOT NULL AND "feedbackPublication"."publishedBy" IS NOT NULL AND "feedbackPublication"."excerpt" IS NOT NULL AND length(trim("feedbackPublication"."excerpt")) BETWEEN 1 AND 300)),
	CONSTRAINT "feedback_hidden" CHECK(("feedbackPublication"."hiddenAt" IS NULL) = ("feedbackPublication"."hiddenBy" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `visible_feedback` ON `feedbackPublication` (`locale`,`publishedAt`) WHERE "feedbackPublication"."publishedAt" IS NOT NULL AND "feedbackPublication"."withdrawnAt" IS NULL AND "feedbackPublication"."hiddenAt" IS NULL;