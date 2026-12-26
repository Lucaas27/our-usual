-- Who said "Interested" about a place to try in a list, which only the people in that list ever see.
-- It goes when the place leaves the list, and when whoever said it leaves, is removed or blocked, or
-- deletes their account: each of those deletes their row in list_people.
CREATE TABLE list_interests (
	list_id TEXT NOT NULL,
	person_id TEXT NOT NULL,
	entry_id TEXT NOT NULL,
	author_id TEXT NOT NULL,
	PRIMARY KEY (list_id, person_id, entry_id, author_id),
	FOREIGN KEY (list_id, person_id, entry_id)
		REFERENCES list_entries (list_id, person_id, entry_id) ON DELETE CASCADE,
	FOREIGN KEY (list_id, author_id) REFERENCES list_people (list_id, person_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX list_interests_by_author ON list_interests (list_id, author_id);

-- As for comments and reactions: the row of what a list's owner takes out stays.
CREATE TRIGGER entry_taken_out_interests AFTER UPDATE OF taken_out ON list_entries
	WHEN new.taken_out = 1 BEGIN
	DELETE FROM list_interests WHERE list_id = new.list_id AND person_id = new.person_id
		AND entry_id = new.entry_id;
END;
