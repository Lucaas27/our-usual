import { openDatabaseSync } from "expo-sqlite";

export const db = openDatabaseSync("tastediary.db");

// Each entry moves the phone's database on by one version. Only ever add to the end:
// people's phones have already run the earlier ones.
const migrations = [
  `CREATE TABLE places (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE visits (
    id TEXT PRIMARY KEY NOT NULL,
    place_id TEXT NOT NULL REFERENCES places (id),
    visited_on TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
    would_go_back INTEGER CHECK (would_go_back IN (0, 1)),
    had TEXT,
    price_pence INTEGER CHECK (price_pence >= 0),
    note TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX visits_by_place ON visits (place_id);`,
  `CREATE TABLE wants (
    place_id TEXT PRIMARY KEY NOT NULL REFERENCES places (id),
    note TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`,
  `CREATE TABLE photos (
    file TEXT PRIMARY KEY NOT NULL,
    visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
    position INTEGER NOT NULL
  );
  CREATE INDEX photos_by_visit ON photos (visit_id);`,
  // Places saved before this, and places added by hand, have only some of these or none.
  `ALTER TABLE places ADD COLUMN overture_id TEXT;
  ALTER TABLE places ADD COLUMN address TEXT;
  ALTER TABLE places ADD COLUMN longitude REAL;
  ALTER TABLE places ADD COLUMN latitude REAL CHECK ((latitude IS NULL) = (longitude IS NULL));
  CREATE UNIQUE INDEX places_by_overture_id ON places (overture_id);`,
  // What someone had was one line of text. It becomes one dish, because splitting it would guess.
  `CREATE TABLE dishes (
    visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (visit_id, position)
  );
  CREATE TABLE companions (
    visit_id TEXT NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (visit_id, position)
  );
  INSERT INTO dishes (visit_id, position, name)
    SELECT id, 0, trim(had) FROM visits WHERE trim(had) <> '';
  ALTER TABLE visits DROP COLUMN had;`,
  // Which visits are in a copy that was saved somewhere else, and when the last one was made.
  `ALTER TABLE visits ADD COLUMN in_copy INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE last_copy (id INTEGER PRIMARY KEY CHECK (id = 1), saved_on TEXT NOT NULL);`,
  // Choices that belong to this phone, such as light or dark.
  `CREATE TABLE settings (name TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`,
];

db.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
const [current] = db.getAllSync<{ user_version: number }>("PRAGMA user_version");
migrations.slice(current?.user_version ?? 0).forEach((migration, index) => {
  const version = (current?.user_version ?? 0) + index + 1;
  db.withTransactionSync(() => {
    db.execSync(migration);
    db.execSync(`PRAGMA user_version = ${version}`);
  });
});
