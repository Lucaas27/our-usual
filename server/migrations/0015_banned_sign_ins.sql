-- Ways to sign in that can't make a new account, because we banned the person before they deleted the
-- last one. It is a keyed hash, so nobody can tell from it whose it was. See `server/src/banned.ts`.
CREATE TABLE banned_sign_ins (
	hash TEXT PRIMARY KEY NOT NULL,
	created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT, WITHOUT ROWID;
