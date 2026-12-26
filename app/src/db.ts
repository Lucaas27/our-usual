import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";

/** The diary. Nothing is here until it opened with every step below done, so that nothing can run
 * on one that is half ready, such as clearing the photos that no visit seems to use. */
export let db: SQLiteDatabase;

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
  // What this phone couldn't take from the account, to ask for again after an update: how much of
  // the account it had seen just before, and which version of the app tried. Everything is asked for
  // once more, because what was passed over until now was never written down. See outbox.ts.
  `CREATE TABLE unread (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL,
    since INTEGER NOT NULL,
    version TEXT NOT NULL
  );
  UPDATE account_here SET seen = 0;`,
  // Since when the account has said that it doesn't have a photo, and when it last said so. The phone
  // that took it may be lost, so this one stops waiting in the end. See outbox.ts.
  `ALTER TABLE photo_jobs ADD COLUMN missing_since INTEGER;
  ALTER TABLE photo_jobs ADD COLUMN asked_at INTEGER;`,
  // The web page where someone saw a place to try. Everything is asked for again, so that one saved
  // on another phone moves here from what this version didn't know.
  `ALTER TABLE wants ADD COLUMN link TEXT;
  UPDATE account_here SET seen = 0;`,
  // How each dish was, for its owner only. What a newer version said of it before this one could read
  // it moves out of `unknown`, or the next change here would take it away. Whatever isn't one of the
  // three is passed over. Everything is asked for again, for the same reason as above.
  `ALTER TABLE dishes ADD COLUMN rating TEXT CHECK (rating IN ('loved', 'ok', 'not-again'));
  UPDATE dishes SET rating = (
    SELECT json_extract(visits.unknown, one.fullkey || '.rating')
    FROM visits, json_each(visits.unknown, '$.dishRatings') AS one
    WHERE visits.id = dishes.visit_id
      AND json_extract(visits.unknown, one.fullkey || '.dish') = dishes.name
      AND json_extract(visits.unknown, one.fullkey || '.rating') IN ('loved', 'ok', 'not-again')
    LIMIT 1);
  UPDATE visits SET unknown = json_remove(unknown, '$.dishRatings');
  UPDATE account_here SET seen = 0;`,
  // The answers to "Would I go back?", which is no longer asked, go for good, also from a visit that
  // isn't saved yet. The server deletes its own, so no visit counts as changed: nothing is sent or
  // asked for again, and what waits to be sent still goes.
  `ALTER TABLE visits DROP COLUMN would_go_back;
  UPDATE settings SET value = json_remove(value, '$.visit.wouldGoBack')
    WHERE name = 'draft' AND json_valid(value);`,
];

/** The server takes no visit or place to try that names more. */
export const mostLists = 100;
/** Which lists something is in, as its row holds them. */
export const fromLists = (lists: string[] = []) =>
  JSON.stringify([...new Set(lists)].slice(-mostLists));
export const toLists = (column: string) => JSON.parse(column) as string[];

function open() {
  const opened = openDatabaseSync("tastediary.db");
  try {
    opened.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    const [current] = opened.getAllSync<{ user_version: number }>("PRAGMA user_version");
    migrations.slice(current?.user_version ?? 0).forEach((migration, index) => {
      const version = (current?.user_version ?? 0) + index + 1;
      opened.withTransactionSync(() => {
        opened.execSync(migration);
        opened.execSync(`PRAGMA user_version = ${version}`);
      });
    });
    return opened;
  } catch (error) {
    close(opened);
    throw error;
  }
}

function close(opened: SQLiteDatabase | undefined) {
  try {
    opened?.closeSync();
  } catch (error) {
    console.error(error);
  }
}

let problem: Error | undefined;
const readers: (() => void)[] = [];

/** What stopped the diary from opening, if anything did. The app then shows only that. */
export const startProblem = () => problem;

const attempt = (work: () => void) => {
  try {
    work();
  } catch (error) {
    console.error(error);
    problem = error instanceof Error ? error : new Error(String(error));
  }
};

/**
 * Opens the diary, and never throws, because this runs before there is a screen to say so on. What
 * can't be opened is left exactly as it is: it may be the only copy.
 */
export function openDiary() {
  problem = undefined;
  attempt(() => {
    close(db as SQLiteDatabase | undefined);
    db = open();
    for (const read of readers) read();
  });
}

/** Reads something from the diary once it is open, and again if it had to be opened again. */
export function whenOpen(read: () => void) {
  readers.push(read);
  if (!problem) attempt(read);
}

openDiary();

export const newId = () =>
  db.getAllSync<{ id: string }>("SELECT lower(hex(randomblob(16))) AS id")[0]!.id;
