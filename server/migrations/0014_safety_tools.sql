-- When we were last reminded of a report that nobody has looked at.
ALTER TABLE reports ADD COLUMN reminded_at INTEGER;
CREATE INDEX reports_waiting ON reports (created_at) WHERE handled_at IS NULL;
