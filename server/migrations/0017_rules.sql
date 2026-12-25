-- Which rules of use someone accepted, by the date on them, and when. Whoever accepts also says that
-- they are 13 or over. Both are empty until then.
ALTER TABLE people ADD COLUMN rules_version TEXT;
ALTER TABLE people ADD COLUMN rules_accepted_at INTEGER;
