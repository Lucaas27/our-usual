-- What each person has in their account, so that a limit can be checked without counting it all
-- again. Triggers keep it right, whichever code writes the diary.
CREATE TABLE diary_totals (
	person_id TEXT PRIMARY KEY REFERENCES people (id) ON DELETE CASCADE,
	-- Visits and places to try, without the deleted ones.
	entries INTEGER NOT NULL DEFAULT 0,
	-- Their text, with 200 more for each row, because a deleted one takes room too.
	bytes INTEGER NOT NULL DEFAULT 0,
	photos INTEGER NOT NULL DEFAULT 0,
	-- Database rows written for them on this day, counted in days since 1970.
	written INTEGER NOT NULL DEFAULT 0,
	written_on INTEGER NOT NULL DEFAULT 0
) STRICT, WITHOUT ROWID;
INSERT INTO diary_totals (person_id, entries, bytes)
	SELECT person_id, count(body),
		sum(200 + length(CAST(id AS BLOB)) + coalesce(length(CAST(body AS BLOB)), 0))
	FROM diary GROUP BY person_id;

CREATE TRIGGER diary_added AFTER INSERT ON diary BEGIN
	INSERT INTO diary_totals (person_id, entries, bytes)
	VALUES (new.person_id, new.body IS NOT NULL,
		200 + length(CAST(new.id AS BLOB)) + coalesce(length(CAST(new.body AS BLOB)), 0))
	ON CONFLICT (person_id) DO UPDATE
	SET entries = entries + excluded.entries, bytes = bytes + excluded.bytes;
END;
CREATE TRIGGER diary_changed AFTER UPDATE OF body ON diary BEGIN
	UPDATE diary_totals
	SET entries = entries + (new.body IS NOT NULL) - (old.body IS NOT NULL),
		bytes = bytes + coalesce(length(CAST(new.body AS BLOB)), 0)
			- coalesce(length(CAST(old.body AS BLOB)), 0)
	WHERE person_id = new.person_id;
END;

-- Which photos are in the bucket.
CREATE TABLE diary_photos (
	person_id TEXT NOT NULL,
	visit_id TEXT NOT NULL,
	photo TEXT NOT NULL,
	PRIMARY KEY (person_id, visit_id, photo),
	FOREIGN KEY (person_id, visit_id) REFERENCES diary (person_id, id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE TRIGGER photo_added AFTER INSERT ON diary_photos BEGIN
	UPDATE diary_totals SET photos = photos + 1 WHERE person_id = new.person_id;
END;
CREATE TRIGGER photo_gone AFTER DELETE ON diary_photos BEGIN
	UPDATE diary_totals SET photos = photos - 1 WHERE person_id = old.person_id;
END;
-- The few that are still on their way are counted a little early.
INSERT OR IGNORE INTO diary_photos (person_id, visit_id, photo)
	SELECT diary.person_id, diary.id, photo.value FROM diary, json_each(diary.body, '$.photos') AS photo
	WHERE diary.kind = 'visit' AND diary.body IS NOT NULL;
