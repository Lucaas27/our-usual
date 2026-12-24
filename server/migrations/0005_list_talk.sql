-- Comments and reactions belong to one visit in one list, and go when it leaves the list.
CREATE TABLE list_comments (
	-- Chosen by the phone, so that sending twice says it only once.
	id TEXT PRIMARY KEY NOT NULL,
	list_id TEXT NOT NULL,
	person_id TEXT NOT NULL,
	entry_id TEXT NOT NULL,
	author_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	words TEXT NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (unixepoch()),
	FOREIGN KEY (list_id, person_id, entry_id)
		REFERENCES list_entries (list_id, person_id, entry_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX list_comments_by_entry ON list_comments (list_id, person_id, entry_id);
CREATE INDEX list_comments_by_author ON list_comments (author_id);

CREATE TABLE list_reactions (
	list_id TEXT NOT NULL,
	person_id TEXT NOT NULL,
	entry_id TEXT NOT NULL,
	author_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	reaction TEXT NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (unixepoch()),
	PRIMARY KEY (list_id, person_id, entry_id, author_id, reaction),
	FOREIGN KEY (list_id, person_id, entry_id)
		REFERENCES list_entries (list_id, person_id, entry_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX list_reactions_by_author ON list_reactions (author_id);

-- Up to when someone has looked at the list. Until they do, it counts from when they joined.
ALTER TABLE list_people ADD COLUMN seen_at INTEGER;
