-- Which visits and places to try are in which lists. It follows the lists named in each diary row.
CREATE TABLE list_entries (
	list_id TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
	person_id TEXT NOT NULL,
	entry_id TEXT NOT NULL,
	added_at INTEGER NOT NULL DEFAULT (unixepoch()),
	-- The list's owner took it out. The row stays, so that changing the visit doesn't put it back.
	taken_out INTEGER NOT NULL DEFAULT 0 CHECK (taken_out IN (0, 1)),
	PRIMARY KEY (list_id, person_id, entry_id),
	FOREIGN KEY (person_id, entry_id) REFERENCES diary (person_id, id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX list_entries_by_entry ON list_entries (person_id, entry_id);
