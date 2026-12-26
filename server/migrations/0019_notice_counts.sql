-- How many notifications one person's doings sent another in a day, so that nobody's phone buzzes all
-- day. The server keeps only today's: see `server/src/notices.ts`.
CREATE TABLE notice_counts (
	to_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	-- In days since 1970.
	day INTEGER NOT NULL,
	from_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
	-- The list of an invitation, which is sent once a day. Empty for everything else.
	invited_to TEXT NOT NULL DEFAULT '',
	sent INTEGER NOT NULL DEFAULT 1,
	PRIMARY KEY (to_id, day, from_id, invited_to)
) STRICT, WITHOUT ROWID;
CREATE INDEX notice_counts_by_sender ON notice_counts (from_id);
CREATE INDEX notice_counts_by_day ON notice_counts (day);
