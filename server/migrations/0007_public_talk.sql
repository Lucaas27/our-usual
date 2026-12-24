-- Whether it was said while the list was public, so where everyone could read it. What people said
-- before that stays between those in the list.
ALTER TABLE list_comments ADD COLUMN public INTEGER NOT NULL DEFAULT 0 CHECK (public IN (0, 1));
ALTER TABLE list_reactions ADD COLUMN public INTEGER NOT NULL DEFAULT 0 CHECK (public IN (0, 1));
