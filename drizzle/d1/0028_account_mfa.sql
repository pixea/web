CREATE TABLE `mfaChallenge` (
	`token` text PRIMARY KEY NOT NULL,
	`purpose` text NOT NULL,
	`value` text NOT NULL,
	`expires` integer NOT NULL,
	FOREIGN KEY (`token`) REFERENCES `session`(`sessionToken`) ON UPDATE cascade ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `mfaFactor` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`kind` text NOT NULL,
	`value` text NOT NULL,
	`counter` integer DEFAULT 0 NOT NULL,
	`created` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `mfaFactor_owner` ON `mfaFactor` (`userId`);--> statement-breakpoint
CREATE TABLE `mfaLimit` (
	`bucket` text PRIMARY KEY NOT NULL,
	`attempts` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mfaLimit_expiry` ON `mfaLimit` (`expires`);--> statement-breakpoint
CREATE TABLE `mfaRecovery` (
	`digest` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `mfaRecovery_owner` ON `mfaRecovery` (`userId`);--> statement-breakpoint
ALTER TABLE `mcpGrant` ADD `mfaMethod` text;--> statement-breakpoint
ALTER TABLE `session` ADD `signedInAt` integer;--> statement-breakpoint
ALTER TABLE `session` ADD `mfaAt` integer;--> statement-breakpoint
ALTER TABLE `session` ADD `mfaMethod` text;