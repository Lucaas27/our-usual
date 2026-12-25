-- Where Apple delivers notifications for a signed-in phone, and which ones it wants. It goes when the
-- phone signs out. A phone that wants none has no row.
CREATE TABLE devices (
	key_hash TEXT PRIMARY KEY NOT NULL REFERENCES sessions (key_hash) ON DELETE CASCADE,
	token TEXT NOT NULL UNIQUE,
	invitations INTEGER NOT NULL CHECK (invitations IN (0, 1)),
	comments INTEGER NOT NULL CHECK (comments IN (0, 1)),
	reactions INTEGER NOT NULL CHECK (reactions IN (0, 1))
) STRICT;
