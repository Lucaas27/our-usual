-- Neither of the two sees the other, whoever asked for it.
CREATE TABLE blocks (
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	blocked_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL DEFAULT (unixepoch()),
	PRIMARY KEY (person_id, blocked_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX blocks_by_blocked ON blocks (blocked_id);

-- What someone asked us to look at. It is hidden from them at once.
CREATE TABLE reports (
	-- Chosen by the phone, so that sending twice reports it only once.
	id TEXT PRIMARY KEY NOT NULL,
	reporter_id TEXT REFERENCES people (id) ON DELETE SET NULL,
	-- Whose words, visit or profile it is.
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	reason TEXT NOT NULL,
	-- All three are empty for a profile. A visit has a list and an entry, and a comment all three.
	list_id TEXT,
	entry_id TEXT,
	comment_id TEXT,
	-- What it said then, because it can be changed or deleted before we look.
	words TEXT,
	created_at INTEGER NOT NULL DEFAULT (unixepoch()),
	handled_at INTEGER
) STRICT;
CREATE INDEX reports_by_reporter ON reports (reporter_id, created_at);
CREATE INDEX reports_by_person ON reports (person_id);
