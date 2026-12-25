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
  // No longer used: which visits were in a copy saved by hand, before accounts replaced those.
  `ALTER TABLE visits ADD COLUMN in_copy INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE last_copy (id INTEGER PRIMARY KEY CHECK (id = 1), saved_on TEXT NOT NULL);`,
  // Choices that belong to this phone, such as light or dark.
  `CREATE TABLE settings (name TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`,
  // What an account doesn't have yet. It is kept even without one, so that signing in later sends
  // everything. A row whose visit or place to try is gone means it was deleted. See outbox.ts.
  `ALTER TABLE visits ADD COLUMN changed_at INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE wants ADD COLUMN changed_at INTEGER NOT NULL DEFAULT 0;
  UPDATE visits SET changed_at = coalesce(unixepoch(created_at) * 1000, 0);
  UPDATE wants SET changed_at = coalesce(unixepoch(created_at) * 1000, 0);
  CREATE TABLE unsent (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('visit', 'want')),
    changed_at INTEGER NOT NULL
  );
  INSERT INTO unsent (id, kind, changed_at) SELECT id, 'visit', changed_at FROM visits;
  INSERT OR IGNORE INTO unsent (id, kind, changed_at)
    SELECT CASE WHEN overture_id IS NULL
        THEN 'name:' || substr(lower(name), 1, 200) ELSE 'place:' || overture_id END,
      'want', changed_at
    FROM wants JOIN places ON places.id = wants.place_id;
  CREATE TABLE photo_jobs (
    file TEXT PRIMARY KEY NOT NULL,
    job TEXT NOT NULL CHECK (job IN ('send', 'fetch'))
  );
  INSERT INTO photo_jobs (file, job) SELECT file, 'send' FROM photos;
  CREATE TABLE account_here (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    person_id TEXT NOT NULL,
    seen INTEGER NOT NULL
  );`,
  // The server's last answers about lists, to show without signal. See lists.ts.
  // Which lists a visit or place to try is in, as a JSON list of IDs.
  `CREATE TABLE answers (path TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL);
  ALTER TABLE visits ADD COLUMN lists TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE wants ADD COLUMN lists TEXT NOT NULL DEFAULT '[]';`,
  // Before the step above, this phone passed over the lists of anything another phone had put in one.
  // Asking for everything once more brings them, or the next change here would take them away.
  `UPDATE account_here SET seen = 0;`,
  // Whether people in the visit's lists may read its note. Everything is asked for again, for the
  // same reason as above.
  `ALTER TABLE visits ADD COLUMN note_shared INTEGER NOT NULL DEFAULT 0
    CHECK (note_shared IN (0, 1));
  UPDATE account_here SET seen = 0;`,
  // What a newer version of the app said about it that this one doesn't know, as JSON. It is sent
  // back with the next change. See records.ts.
  `ALTER TABLE visits ADD COLUMN unknown TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE wants ADD COLUMN unknown TEXT NOT NULL DEFAULT '{}';`,
];

/** The server takes no visit or place to try that names more. */
export const mostLists = 100;
/** Which lists something is in, as its row holds them. */
export const fromLists = (lists: string[] = []) =>
  JSON.stringify([...new Set(lists)].slice(-mostLists));
export const toLists = (column: string) => JSON.parse(column) as string[];

db.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
const [current] = db.getAllSync<{ user_version: number }>("PRAGMA user_version");
migrations.slice(current?.user_version ?? 0).forEach((migration, index) => {
  const version = (current?.user_version ?? 0) + index + 1;
  db.withTransactionSync(() => {
    db.execSync(migration);
    db.execSync(`PRAGMA user_version = ${version}`);
  });
});

export const newId = () =>
  db.getAllSync<{ id: string }>("SELECT lower(hex(randomblob(16))) AS id")[0]!.id;
