-- Whether someone in a public list lets everyone see what they put in it. Empty until they answer,
-- which counts as no. The owner has no answer here, because making the list public was theirs.
ALTER TABLE list_people ADD COLUMN shown INTEGER CHECK (shown IN (0, 1));

CREATE INDEX lists_public ON lists (id) WHERE audience = 'public';
