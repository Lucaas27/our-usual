-- Times are whole seconds since 1970.
CREATE TABLE people (
	id TEXT PRIMARY KEY NOT NULL,
	name TEXT,
	photo TEXT,
	created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

-- The ways a person can sign in: at most one Apple and one Google account each.
CREATE TABLE sign_ins (
	provider TEXT NOT NULL CHECK (provider IN ('apple', 'google')),
	subject TEXT NOT NULL,
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL DEFAULT (unixepoch()),
	PRIMARY KEY (provider, subject),
	UNIQUE (person_id, provider)
) STRICT;

-- One for each signed-in phone. Only a hash of its key is kept.
CREATE TABLE sessions (
	key_hash TEXT PRIMARY KEY NOT NULL,
	person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	last_used_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE INDEX sessions_by_person ON sessions (person_id);

-- Codes that Apple or Google must sign, so a stolen token can't be used a second time.
CREATE TABLE sign_in_codes (
	code_hash TEXT PRIMARY KEY NOT NULL,
	expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX sign_in_codes_by_expiry ON sign_in_codes (expires_at);
