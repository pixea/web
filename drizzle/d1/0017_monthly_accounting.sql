CREATE TABLE `accountingReport` (
	`revision` text PRIMARY KEY NOT NULL,
	`period` text NOT NULL,
	`generated` text NOT NULL,
	`actor` text NOT NULL,
	`report` text NOT NULL,
	CONSTRAINT "accounting_period" CHECK(length("accountingReport"."period")=7 AND length("accountingReport"."revision")=64 AND json_valid("accountingReport"."report") AND json_extract("accountingReport"."report", '$.period') IS "accountingReport"."period")
);
--> statement-breakpoint
CREATE INDEX `accounting_month` ON `accountingReport` (`period`,`generated`);