CREATE TABLE `plan_budget` (
	`brand_id` integer NOT NULL,
	`month` text NOT NULL,
	`amount` integer NOT NULL,
	`reason` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`brand_id`, `month`),
	FOREIGN KEY (`brand_id`) REFERENCES `brand`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "plan_budget_month_valid" CHECK("plan_budget"."month" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' AND substr("plan_budget"."month", 6, 2) BETWEEN '01' AND '12'),
	CONSTRAINT "plan_budget_amount_valid" CHECK(typeof("plan_budget"."amount") = 'integer' AND "plan_budget"."amount" >= 0),
	CONSTRAINT "plan_budget_reason_length" CHECK(length("plan_budget"."reason") BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE TABLE `plan_campaign` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`brand_id` integer NOT NULL,
	`name` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`status` text NOT NULL,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`brand_id`) REFERENCES `brand`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "plan_campaign_name_length" CHECK(length("plan_campaign"."name") BETWEEN 1 AND 120),
	CONSTRAINT "plan_campaign_status_valid" CHECK("plan_campaign"."status" IN ('planned', 'live', 'done')),
	CONSTRAINT "plan_campaign_dates_valid" CHECK(date("plan_campaign"."start_date") IS "plan_campaign"."start_date" AND date("plan_campaign"."end_date") IS "plan_campaign"."end_date" AND "plan_campaign"."end_date" >= "plan_campaign"."start_date")
);
--> statement-breakpoint
CREATE INDEX `plan_campaign_dates_idx` ON `plan_campaign` (`start_date`,`end_date`);--> statement-breakpoint
CREATE TABLE `plan_campaign_line` (
	`campaign_id` integer NOT NULL,
	`channel` text NOT NULL,
	`amount` integer NOT NULL,
	PRIMARY KEY(`campaign_id`, `channel`),
	FOREIGN KEY (`campaign_id`) REFERENCES `plan_campaign`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "plan_campaign_line_channel_valid" CHECK("plan_campaign_line"."channel" IN ('TV', 'PRESS', 'RADIO', 'OOH', 'DIGITAL', 'META', 'YOUTUBE', 'TIKTOK')),
	CONSTRAINT "plan_campaign_line_amount_valid" CHECK(typeof("plan_campaign_line"."amount") = 'integer' AND "plan_campaign_line"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE `plan_change` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity` text NOT NULL,
	`entity_key` text NOT NULL,
	`action` text NOT NULL,
	`before` text,
	`after` text,
	`reason` text,
	`created_at` integer NOT NULL,
	CONSTRAINT "plan_change_entity_valid" CHECK("plan_change"."entity" IN ('campaign', 'budget')),
	CONSTRAINT "plan_change_action_valid" CHECK("plan_change"."action" IN ('create', 'update', 'delete'))
);
--> statement-breakpoint
CREATE TRIGGER `plan_change_no_update` BEFORE UPDATE ON `plan_change`
BEGIN SELECT RAISE(ABORT, 'The Plan change log cannot be changed.'); END;
--> statement-breakpoint
CREATE TRIGGER `plan_change_no_delete` BEFORE DELETE ON `plan_change`
BEGIN SELECT RAISE(ABORT, 'The Plan change log cannot be deleted.'); END;
