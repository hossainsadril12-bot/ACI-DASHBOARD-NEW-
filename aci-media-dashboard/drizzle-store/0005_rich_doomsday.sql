CREATE TABLE `atl_competitor` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`atl_slug` text NOT NULL,
	`name` text NOT NULL,
	`norm_name` text NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`skipped_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`atl_slug`) REFERENCES `atl_category`(`slug`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "atl_competitor_name_length" CHECK(length("atl_competitor"."name") BETWEEN 1 AND 120),
	CONSTRAINT "atl_competitor_norm_name_length" CHECK(length("atl_competitor"."norm_name") BETWEEN 1 AND 120)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `atl_competitor_slug_norm_uq` ON `atl_competitor` (`atl_slug`,`norm_name`);--> statement-breakpoint
CREATE UNIQUE INDEX `atl_competitor_id_slug_uq` ON `atl_competitor` (`id`,`atl_slug`);--> statement-breakpoint
CREATE TABLE `atl_competitor_name` (
	`atl_slug` text NOT NULL,
	`norm_name` text NOT NULL,
	`name` text NOT NULL,
	`competitor_id` integer NOT NULL,
	PRIMARY KEY(`atl_slug`, `norm_name`),
	FOREIGN KEY (`competitor_id`,`atl_slug`) REFERENCES `atl_competitor`(`id`,`atl_slug`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "atl_competitor_name_name_length" CHECK(length("atl_competitor_name"."name") BETWEEN 1 AND 120),
	CONSTRAINT "atl_competitor_name_norm_name_length" CHECK(length("atl_competitor_name"."norm_name") BETWEEN 1 AND 120)
);
--> statement-breakpoint
CREATE INDEX `atl_competitor_name_competitor_idx` ON `atl_competitor_name` (`competitor_id`);--> statement-breakpoint
-- Seed: every competitor of each ATL category, from the active version of its dataset ("atl:<slug>").
-- A competitor is a name in data.brands that is not one of the category's own_brands and not blank/Others/Total/All.
-- Names are trimmed with tabs/newlines made spaces and runs of spaces collapsed (four passes: runs up to 16), like
-- cleanName; norm_name is that lower-cased, like normName (SQLite lower() only folds ASCII; names are ASCII in practice).
-- First spelling in file order wins. Never changes dataset_version. INSERT OR IGNORE: safe to re-run right after it
-- runs; not meant to be re-run after renames or merges.
INSERT OR IGNORE INTO `atl_competitor` (`atl_slug`, `name`, `norm_name`, `hidden`, `skipped_at`, `created_at`)
WITH `brand_row` AS (
	SELECT c.`slug` AS `atl_slug`, c.`own_brands` AS `own_brands`, b.`key` AS `pos`,
		trim(replace(replace(replace(replace(replace(replace(replace(b.`value`, char(9), ' '), char(10), ' '), char(13), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')) AS `name`
	FROM `atl_category` c
	JOIN `dataset` d ON d.`key` = 'atl:' || c.`slug`
	JOIN `dataset_version` v ON v.`id` = d.`active_version_id`
	JOIN json_each(CASE WHEN json_valid(v.`data`) AND json_type(v.`data`, '$.brands') = 'array' THEN v.`data` ELSE '{"brands":[]}' END, '$.brands') b
	WHERE b.`type` = 'text'
)
SELECT r.`atl_slug`, r.`name`, lower(r.`name`), 0, NULL, CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM `brand_row` r
WHERE length(r.`name`) BETWEEN 1 AND 120
	AND lower(r.`name`) NOT IN ('others', 'total', 'all')
	AND NOT EXISTS (
		SELECT 1 FROM json_each(r.`own_brands`) o
		WHERE o.`type` = 'text'
			AND lower(trim(replace(replace(replace(replace(replace(replace(replace(o.`value`, char(9), ' '), char(10), ' '), char(13), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '))) = lower(r.`name`)
	)
ORDER BY r.`atl_slug`, r.`pos`;
--> statement-breakpoint
-- Each seeded competitor's own name is one of its spellings.
INSERT OR IGNORE INTO `atl_competitor_name` (`atl_slug`, `norm_name`, `name`, `competitor_id`)
SELECT `atl_slug`, `norm_name`, `name`, `id` FROM `atl_competitor`;
