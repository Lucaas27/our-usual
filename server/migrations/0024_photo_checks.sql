-- What a computer said about each photo that other people could see. While photos are
-- checked, nobody else gets one that isn't here as 'clear' or 'old', so one that is missing is safe. A private photo never gets a row.
-- The triggers write the rows, whichever code shares a photo. See `server/src/photo-checks.ts`.
CREATE TABLE photo_checks (
	id TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(8)))),
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	-- Empty for someone's own photo, and then `photo` is the whole name of its file.
	visit_id TEXT NOT NULL,
	photo TEXT NOT NULL,
	-- 'old' was shared before there were checks. Others go on seeing it until it has had its turn.
	-- 'failed' couldn't be read, though others could. It stays hidden.
	state TEXT NOT NULL DEFAULT 'waiting'
		CHECK (state IN ('old', 'waiting', 'clear', 'flagged', 'failed')),
	-- Which upload the answer is about. A new file under the same name is another version.
	version TEXT,
	-- The SHA-256 of that file. Phones may send the same one again, and then the answer still holds.
	hash TEXT,
	-- What the computer answered, in a few words of its own.
	said TEXT,
	since INTEGER NOT NULL DEFAULT (unixepoch()),
	tries INTEGER NOT NULL DEFAULT 0,
	-- When to check it next. Empty once there is nothing to do.
	due_at INTEGER DEFAULT (unixepoch()),
	checked_at INTEGER,
	-- When its author asked us to look again.
	asked_at INTEGER,
	PRIMARY KEY (person_id, visit_id, photo)
) STRICT, WITHOUT ROWID;
CREATE INDEX photo_checks_due ON photo_checks (state, due_at) WHERE due_at IS NOT NULL;
CREATE INDEX photo_checks_asked ON photo_checks (asked_at) WHERE asked_at IS NOT NULL;

-- One row while photos are checked, and none until we switch that on. Until then everyone sees what is
-- shared with them, and photos are written down as 'old'.
CREATE TABLE photo_checking (
	only INTEGER PRIMARY KEY CHECK (only = 1),
	since INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

-- How many were looked at in each calendar month, such as '2026-12', so that a limit can be kept.
CREATE TABLE photo_check_counts (
	month TEXT PRIMARY KEY NOT NULL,
	asked INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- When we were last emailed that photos can't be checked. One row at most.
CREATE TABLE photo_check_alarm (
	only INTEGER PRIMARY KEY CHECK (only = 1),
	told_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

INSERT INTO photo_checks (person_id, visit_id, photo, state)
	SELECT DISTINCT shot.person_id, shot.visit_id, shot.photo, 'old' FROM lists
	JOIN list_entries AS entry ON entry.list_id = lists.id AND entry.taken_out = 0
	JOIN diary_photos AS shot ON shot.person_id = entry.person_id AND shot.visit_id = entry.entry_id
	WHERE lists.audience <> 'me';
INSERT INTO photo_checks (person_id, visit_id, photo, state)
	SELECT id, '', photo, 'old' FROM people WHERE photo IS NOT NULL;

-- Sharing an old photo again waits for its check, like a new one. So does one whose turn came while
-- nobody else could see it.
CREATE TRIGGER entry_added_checks AFTER INSERT ON list_entries
	WHEN new.taken_out = 0 AND EXISTS (SELECT 1 FROM lists
		WHERE id = new.list_id AND audience <> 'me') BEGIN
	INSERT INTO photo_checks (person_id, visit_id, photo, state)
	SELECT person_id, visit_id, photo,
		iif(EXISTS (SELECT 1 FROM photo_checking), 'waiting', 'old') FROM diary_photos
		WHERE person_id = new.person_id AND visit_id = new.entry_id
	ON CONFLICT (person_id, visit_id, photo) DO UPDATE
		SET state = excluded.state, since = unixepoch(), due_at = unixepoch()
		WHERE state = 'old' OR (state = 'waiting' AND due_at IS NULL);
END;
CREATE TRIGGER list_shared_checks AFTER UPDATE OF audience ON lists
	WHEN new.audience <> 'me' AND new.audience <> old.audience BEGIN
	INSERT INTO photo_checks (person_id, visit_id, photo, state)
	SELECT shot.person_id, shot.visit_id, shot.photo,
		iif(EXISTS (SELECT 1 FROM photo_checking), 'waiting', 'old') FROM list_entries AS entry
		JOIN diary_photos AS shot ON shot.person_id = entry.person_id AND shot.visit_id = entry.entry_id
		WHERE entry.list_id = new.id AND entry.taken_out = 0
	ON CONFLICT (person_id, visit_id, photo) DO UPDATE
		SET state = excluded.state, since = unixepoch(), due_at = unixepoch()
		WHERE state = 'old' OR (state = 'waiting' AND due_at IS NULL);
END;
CREATE TRIGGER photo_added_checks AFTER INSERT ON diary_photos
	WHEN EXISTS (SELECT 1 FROM list_entries AS entry JOIN lists ON lists.id = entry.list_id
		WHERE entry.person_id = new.person_id AND entry.entry_id = new.visit_id
			AND entry.taken_out = 0 AND lists.audience <> 'me') BEGIN
	INSERT INTO photo_checks (person_id, visit_id, photo, state)
	VALUES (new.person_id, new.visit_id, new.photo,
		iif(EXISTS (SELECT 1 FROM photo_checking), 'waiting', 'old'))
	ON CONFLICT (person_id, visit_id, photo) DO NOTHING;
END;
CREATE TRIGGER photo_gone_checks AFTER DELETE ON diary_photos BEGIN
	DELETE FROM photo_checks WHERE person_id = old.person_id AND visit_id = old.visit_id
		AND photo = old.photo;
END;
CREATE TRIGGER face_changed_checks AFTER UPDATE OF photo ON people
	WHEN new.photo IS NOT old.photo BEGIN
	DELETE FROM photo_checks WHERE person_id = new.id AND visit_id = '';
	INSERT INTO photo_checks (person_id, visit_id, photo, state)
	SELECT new.id, '', new.photo,
		iif(EXISTS (SELECT 1 FROM photo_checking), 'waiting', 'old')
		WHERE new.photo IS NOT NULL;
END;
