-- Whoever puts a place to try in a list is interested in it from the start. They can take that back,
-- and changing the place later doesn't say it again. Places already in a list stay as they are.
CREATE TRIGGER entry_added_interest AFTER INSERT ON list_entries
	WHEN new.taken_out = 0 AND EXISTS (SELECT 1 FROM diary
		WHERE person_id = new.person_id AND id = new.entry_id AND kind = 'want') BEGIN
	INSERT INTO list_interests (list_id, person_id, entry_id, author_id)
		VALUES (new.list_id, new.person_id, new.entry_id, new.person_id);
END;
