-- One row for each visit and each place to try, as the phone wrote it. A deleted one keeps its row
-- with no body, so that another phone can't bring it back.
CREATE TABLE diary (
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	id TEXT NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('visit', 'want')),
	body TEXT,
	-- When the phone says it changed, in milliseconds. The latest change is the one kept.
	changed_at INTEGER NOT NULL,
	-- Counts up for each person, so a phone can ask for only what it hasn't seen.
	seq INTEGER NOT NULL,
	PRIMARY KEY (person_id, id)
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX diary_by_seq ON diary (person_id, seq);
