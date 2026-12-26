ALTER TABLE `order` ADD `materialEstimates` text;--> statement-breakpoint
ALTER TABLE `order` ADD `materialActuals` text;--> statement-breakpoint
CREATE INDEX `orders_by_created` ON `order` (`created`,`id`);--> statement-breakpoint
ALTER TABLE `product` ADD `materialRules` text;