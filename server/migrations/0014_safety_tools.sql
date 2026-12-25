-- When we were last reminded of a report that nobody has looked at.
ALTER TABLE reports ADD COLUMN reminded_at INTEGER;
CREATE INDEX reports_waiting ON reports (created_at) WHERE handled_at IS NULL;

-- Accounts that can't share, until we lift it. Their diary still works. Only a command in
-- `server/safety/` writes here.
CREATE TABLE suspensions (
	person_id TEXT PRIMARY KEY NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	-- A ban isn't meant to end.
	for_good INTEGER NOT NULL DEFAULT 0 CHECK (for_good IN (0, 1)),
	since INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT, WITHOUT ROWID;
