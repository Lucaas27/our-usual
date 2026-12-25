-- Set once the app on this phone has said that it can ask someone to sign in again. From then on it
-- must, before anything that can't be undone.
ALTER TABLE sessions ADD COLUMN must_prove INTEGER NOT NULL DEFAULT 0 CHECK (must_prove IN (0, 1));
-- To find the ones that ran out.
CREATE INDEX sessions_by_use ON sessions (last_used_at);

-- The phones that were signed in to an account when its owner deleted it, so that each can be told to
-- erase its copy. Nothing here says whose they were.
CREATE TABLE deleted_sessions (
	key_hash TEXT PRIMARY KEY NOT NULL,
	expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX deleted_sessions_by_expiry ON deleted_sessions (expires_at);
