-- What someone who reported something added in their own words.
ALTER TABLE reports ADD COLUMN details TEXT;

-- Reports that the law may ask us to keep: see `server/src/held.ts`. Nothing here points at `people` or
-- `reports`, so that it stays when either of them goes. The app can never read it.
CREATE TABLE held_reports (
	-- The same as the report's.
	id TEXT PRIMARY KEY NOT NULL,
	-- Empty once what was held is gone, and only the reference is left.
	person_id TEXT,
	-- When the thing that was reported was shared, as far as we know.
	shared_at INTEGER NOT NULL,
	held_at INTEGER NOT NULL DEFAULT (unixepoch()),
	-- When what was held goes.
	until INTEGER NOT NULL,
	-- What the authority called our report, and when we sent it.
	reference TEXT,
	sent_at INTEGER
) STRICT;

-- One row for the report, the account, and each thing the person did, as JSON.
CREATE TABLE held_things (
	report_id TEXT NOT NULL REFERENCES held_reports (id) ON DELETE CASCADE,
	what TEXT NOT NULL,
	body TEXT NOT NULL
) STRICT;
CREATE INDEX held_things_by_report ON held_things (report_id);

-- Photos to copy to `held/<report>/<name>`, and whether they are there.
CREATE TABLE held_files (
	report_id TEXT NOT NULL REFERENCES held_reports (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	source TEXT NOT NULL,
	-- Where to look when there is nothing at the first.
	other_source TEXT,
	state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'saved', 'missing')),
	PRIMARY KEY (report_id, name)
) STRICT, WITHOUT ROWID;
CREATE INDEX held_files_waiting ON held_files (report_id) WHERE state = 'waiting';
