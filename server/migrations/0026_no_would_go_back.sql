-- "Would I go back?" is no longer asked. The owner approved deleting the answers for good on
-- 26 December 2026. Older apps still send theirs with every change of a visit, so they are dropped here
-- as they come in, whichever code writes the diary: also the code that is live while this runs.
CREATE TRIGGER no_would_go_back_added AFTER INSERT ON diary
	WHEN json_type(new.body, '$.wouldGoBack') IS NOT NULL BEGIN
	-- On someone's first visit this can run before `diary_added`. What goes here must be counted too.
	INSERT INTO diary_totals (person_id) VALUES (new.person_id) ON CONFLICT DO NOTHING;
	UPDATE diary SET body = json_remove(body, '$.wouldGoBack')
	WHERE person_id = new.person_id AND id = new.id;
END;
CREATE TRIGGER no_would_go_back_changed AFTER UPDATE OF body ON diary
	WHEN json_type(new.body, '$.wouldGoBack') IS NOT NULL BEGIN
	UPDATE diary SET body = json_remove(body, '$.wouldGoBack')
	WHERE person_id = new.person_id AND id = new.id;
END;

-- `changed_at` and `seq` stay. Phones needn't fetch these visits again, because each one clears its own
-- answers when the app updates, and a change that is still waiting on a phone must win as before.
-- Copies in `reports` and `held_things` stay too: they are the record of what was reported.
UPDATE diary SET body = json_remove(body, '$.wouldGoBack')
	WHERE json_type(body, '$.wouldGoBack') IS NOT NULL;
