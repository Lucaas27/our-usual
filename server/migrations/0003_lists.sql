-- Times are whole seconds since 1970.
CREATE TABLE lists (
	-- Chosen by the phone, so that asking twice makes only one.
	id TEXT PRIMARY KEY NOT NULL,
	owner_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	-- Who may open it: only its owner, the people in it, or anyone.
	audience TEXT NOT NULL DEFAULT 'me' CHECK (audience IN ('me', 'people', 'public')),
	created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE INDEX lists_by_owner ON lists (owner_id);

-- Everyone in a list, its owner too. Someone who was asked but hasn't answered has no joined_at.
CREATE TABLE list_people (
	list_id TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	joined_at INTEGER,
	PRIMARY KEY (list_id, person_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX list_people_by_person ON list_people (person_id);

-- Links that let one person in, once. Only a hash of the code in the link is kept.
CREATE TABLE list_links (
	code_hash TEXT PRIMARY KEY NOT NULL,
	list_id TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX list_links_by_list ON list_links (list_id);
