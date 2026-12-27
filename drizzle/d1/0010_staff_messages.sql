CREATE TABLE `directMail` (
	`id` text PRIMARY KEY NOT NULL,
	`recipient` text NOT NULL,
	`subject` text NOT NULL,
	`locale` text NOT NULL,
	`note` text NOT NULL,
	`created` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`tag` text,
	`providerId` text,
	`payload` text,
	`lease` text,
	`tried` text,
	`sent` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `directMail_tag_unique` ON `directMail` (`tag`);--> statement-breakpoint
CREATE INDEX `mail_recipient` ON `directMail` (`recipient`,`created`);--> statement-breakpoint
CREATE INDEX `direct_mail_sent` ON `directMail` (`sent`,`id`);--> statement-breakpoint
ALTER TABLE `outbox` ADD `subject` text;--> statement-breakpoint
ALTER TABLE `outbox` ADD `locale` text;--> statement-breakpoint
ALTER TABLE `outbox` ADD `tag` text;--> statement-breakpoint
ALTER TABLE `outbox` ADD `providerId` text;--> statement-breakpoint
CREATE UNIQUE INDEX `outbox_tag_unique` ON `outbox` (`tag`);--> statement-breakpoint
CREATE INDEX `order_mail_sent` ON `outbox` (`sent`,`id`) WHERE "outbox"."staff"=0 and "outbox"."sent" is not null;--> statement-breakpoint
CREATE INDEX `orders_by_phone` ON `order` (replace(replace(replace(replace(replace(replace(replace(phone,' ',''),'+',''),'-',''),'.',''),'/',''),'(',''),')',''),`created`);
