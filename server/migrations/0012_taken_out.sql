-- What people said about a visit goes for good when the visit is taken out of the list, whoever takes
-- it out. The row itself now stays even when its author leaves, so nothing else would delete it.
CREATE TRIGGER entry_taken_out AFTER UPDATE OF taken_out ON list_entries WHEN new.taken_out = 1 BEGIN
	DELETE FROM list_comments WHERE list_id = new.list_id AND person_id = new.person_id
		AND entry_id = new.entry_id;
	DELETE FROM list_reactions WHERE list_id = new.list_id AND person_id = new.person_id
		AND entry_id = new.entry_id;
END;

-- Links now stop for good when a list becomes "Only me". These are from before that.
DELETE FROM list_links WHERE list_id IN (SELECT id FROM lists WHERE audience = 'me');
