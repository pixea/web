CREATE TABLE `feedbackPolicy` (
	`id` integer PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`rates` text DEFAULT '[]' NOT NULL,
	`minimum` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "single_policy" CHECK("feedbackPolicy"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE `feedback` ADD `userId` text REFERENCES "user"(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `feedback` ADD `percent` integer;--> statement-breakpoint
ALTER TABLE `feedback` ADD `redeemedBy` text REFERENCES "order"(id);--> statement-breakpoint
CREATE INDEX `available_rewards` ON `feedback` (`userId`,`redeemedBy`,`percent`);--> statement-breakpoint
CREATE UNIQUE INDEX `reward_redemption` ON `feedback` (`redeemedBy`);