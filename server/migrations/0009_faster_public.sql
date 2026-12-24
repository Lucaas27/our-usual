-- Public lists are found by where their places are, and dishes by the place. Without these, each
-- search reads every visit that anyone has put in a list.
CREATE INDEX diary_by_latitude ON diary (body ->> '$.place.position.latitude')
	WHERE kind = 'visit' AND body IS NOT NULL;
CREATE INDEX diary_by_place ON diary (body ->> '$.place.overtureId')
	WHERE kind = 'visit' AND body IS NOT NULL;
