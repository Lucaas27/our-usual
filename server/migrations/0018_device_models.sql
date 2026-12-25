-- What a signed-in device calls its model, such as iPhone 17, so that its owner can tell them apart.
-- Empty until an app that says it is used there.
ALTER TABLE sessions ADD COLUMN model TEXT;
