CREATE TABLE IF NOT EXISTS `mcpGrant` (
	`id` text PRIMARY KEY NOT NULL,
	`server` text NOT NULL,
	`origin` text NOT NULL,
	`client` text NOT NULL,
	`callback` text NOT NULL,
	`challenge` text NOT NULL,
	`principal` text NOT NULL,
	`identity` text NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL,
	`code` text,
	`access` text,
	`until` integer,
	`refresh` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `mcpGrant_code_unique` ON `mcpGrant` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `mcpGrant_access_unique` ON `mcpGrant` (`access`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `mcpGrant_refresh_unique` ON `mcpGrant` (`refresh`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `mcpGrant_owner` ON `mcpGrant` (`principal`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `mcpGrant_expiry` ON `mcpGrant` (`expires`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `mcpReview` (
	`id` text PRIMARY KEY NOT NULL,
	`grantId` text NOT NULL,
	`tool` text NOT NULL,
	`payload` text,
	`expires` integer NOT NULL,
	`state` text NOT NULL,
	`result` text,
	FOREIGN KEY (`grantId`) REFERENCES `mcpGrant`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `mcpReview_owner` ON `mcpReview` (`grantId`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `mcpReview_expiry` ON `mcpReview` (`expires`);