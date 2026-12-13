CREATE TABLE `staff` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`must_change` integer DEFAULT true NOT NULL,
	`role` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`sections` text NOT NULL,
	`businesses` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "staff_id_format" CHECK(length("staff"."id") BETWEEN 2 AND 40 AND "staff"."id" NOT GLOB '*[^A-Z0-9._-]*'),
	CONSTRAINT "staff_name_length" CHECK(length("staff"."name") BETWEEN 1 AND 80),
	CONSTRAINT "staff_role_valid" CHECK("staff"."role" IN ('editor', 'viewer'))
);
--> statement-breakpoint
ALTER TABLE `admin_session` ADD `staff_id` text REFERENCES staff(id);