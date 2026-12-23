import { openDatabaseSync } from "expo-sqlite";

export const db = openDatabaseSync("our-usual.db");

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
