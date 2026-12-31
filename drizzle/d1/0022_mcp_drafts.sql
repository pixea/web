CREATE TABLE IF NOT EXISTS `mcpDraft` (
	`grantId` text NOT NULL,
	`topic` text NOT NULL,
	`payload` text NOT NULL,
	`expires` integer NOT NULL,
	PRIMARY KEY(`grantId`, `topic`),
	FOREIGN KEY (`grantId`) REFERENCES `mcpGrant`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `mcpDraft_expiry` ON `mcpDraft` (`expires`);