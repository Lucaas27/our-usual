-- What we did about reports: what, when and on which one. Never what was reported, or whose it was. The
-- page for the owner and the commands both write here. It goes after a year (`forgetLog` in
-- `server/src/safety-actions.ts`), or before that with the account, as the triggers below do.
CREATE TABLE safety_log (
	id INTEGER PRIMARY KEY,
	action TEXT NOT NULL,
	-- The ID of the report, or of the row in `photo_checks`. Empty when a command was given a person.
	about TEXT,
	via TEXT NOT NULL CHECK (via IN ('page', 'command')),
	done_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE INDEX safety_log_about ON safety_log (about);
CREATE TRIGGER report_gone_log AFTER DELETE ON reports BEGIN
	DELETE FROM safety_log WHERE about = old.id;
END;
CREATE TRIGGER held_gone_log AFTER DELETE ON held_reports
	WHEN NOT EXISTS (SELECT 1 FROM reports WHERE id = old.id) BEGIN
	DELETE FROM safety_log WHERE about = old.id;
END;
CREATE TRIGGER check_gone_log AFTER DELETE ON photo_checks BEGIN
	DELETE FROM safety_log WHERE about = old.id;
END;

-- Profile photos that we took off, whose file still has to go. It goes only once what is held of that
-- person is copied: `deleteRemoved` in `server/src/held.ts`.
CREATE TABLE removed_photos (
	key TEXT PRIMARY KEY NOT NULL,
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX removed_photos_by_person ON removed_photos (person_id);
