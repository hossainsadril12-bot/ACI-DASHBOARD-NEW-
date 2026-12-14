ALTER TABLE `staff` ADD `brands` text;
--> statement-breakpoint
CREATE TRIGGER `staff_brands_valid_insert` BEFORE INSERT ON `staff`
WHEN NEW.`brands` IS NOT NULL AND NEW.`brands` <> 'null'
  AND (NEW.`businesses` IS NULL OR NEW.`businesses` = 'null'
       OR CASE WHEN json_valid(NEW.`brands`) THEN json_type(NEW.`brands`) <> 'object' ELSE 1 END)
BEGIN SELECT RAISE(ABORT, 'A brand limit needs a business limit and a brand list per business.'); END;
--> statement-breakpoint
CREATE TRIGGER `staff_brands_valid_update` BEFORE UPDATE OF `brands`, `businesses` ON `staff`
WHEN NEW.`brands` IS NOT NULL AND NEW.`brands` <> 'null'
  AND (NEW.`businesses` IS NULL OR NEW.`businesses` = 'null'
       OR CASE WHEN json_valid(NEW.`brands`) THEN json_type(NEW.`brands`) <> 'object' ELSE 1 END)
BEGIN SELECT RAISE(ABORT, 'A brand limit needs a business limit and a brand list per business.'); END;
