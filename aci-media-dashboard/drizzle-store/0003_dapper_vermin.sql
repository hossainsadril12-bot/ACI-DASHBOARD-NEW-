CREATE TABLE `ooh_photo` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`bytes` blob NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "ooh_photo_id_format" CHECK(length("ooh_photo"."id") = 32 AND "ooh_photo"."id" NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT "ooh_photo_type_valid" CHECK("ooh_photo"."type" IN ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "ooh_photo_size_valid" CHECK("ooh_photo"."size_bytes" > 0 AND "ooh_photo"."size_bytes" <= 4194304 AND "ooh_photo"."size_bytes" = length("ooh_photo"."bytes"))
);

--> statement-breakpoint
CREATE TRIGGER `ooh_photo_no_update` BEFORE UPDATE ON `ooh_photo`
BEGIN SELECT RAISE(ABORT, 'Photos cannot be changed.'); END;
--> statement-breakpoint
CREATE TRIGGER `ooh_photo_no_delete` BEFORE DELETE ON `ooh_photo`
BEGIN SELECT RAISE(ABORT, 'Photos cannot be deleted.'); END;
