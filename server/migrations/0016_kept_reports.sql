-- What other people could see of a reported visit or profile, as JSON, with the names of the photos we
-- copied beside it. Its author may change or delete it before we look. Emptied once we have.
ALTER TABLE reports ADD COLUMN kept TEXT;
