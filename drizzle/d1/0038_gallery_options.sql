ALTER TABLE `gallery` ADD `agreed` integer;--> statement-breakpoint
ALTER TABLE `gallery` ADD `note` text;--> statement-breakpoint
ALTER TABLE `gallery` ADD `password` text;--> statement-breakpoint
ALTER TABLE `gallery` ADD `watermark` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `gallery` ADD `clientEmail` text;--> statement-breakpoint
ALTER TABLE `gallery` ADD `remind` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `photographer` ADD `phone` text;--> statement-breakpoint
ALTER TABLE `photographer` ADD `signature` text;