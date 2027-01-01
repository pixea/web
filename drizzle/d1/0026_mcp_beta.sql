CREATE TABLE `mcpBeta` (
	`userId` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `mcpGrant` ADD `betaUserId` text REFERENCES mcpBeta(userId) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `mcpGrant_beta` ON `mcpGrant` (`betaUserId`);
